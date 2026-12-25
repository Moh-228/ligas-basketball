-- Phase 4, part 2: player totals, averages and leaders. Nothing is stored: they are
-- added up when asked, from the stats of finished matches. Unknown values are left
-- out of both the sum and the number of games it is divided by; they are never zero.

-- One row per player who played at least one finished match of the division.
create function private.player_totals(division uuid)
returns table (player_id uuid, team_id uuid, team_name text, jersey text,
  first_name text, last_name text, games int, team_games int,
  points int, points_games int, made_1 int, made_1_games int, made_2 int, made_2_games int,
  made_3 int, made_3_games int, fouls int, fouls_games int)
language sql stable security definer set search_path = '' as $$
  with lines as (
    select s.*, m.scheduled_at
    from public.matches m
    join public.match_player_stats s on s.match_id = m.id
    where m.division_id = player_totals.division and m.status = 'finished'
  ), totals as (
    select l.player_id, count(*)::int as games,
      sum(l.points)::int as points, count(l.points)::int as points_games,
      sum(l.made_1)::int as made_1, count(l.made_1)::int as made_1_games,
      sum(l.made_2)::int as made_2, count(l.made_2)::int as made_2_games,
      sum(l.made_3)::int as made_3, count(l.made_3)::int as made_3_games,
      sum(l.fouls)::int as fouls, count(l.fouls)::int as fouls_games,
      (array_agg(l.team_id order by l.scheduled_at desc nulls last))[1] as last_team
    from lines l group by l.player_id
  )
  select p.id, t.id, t.name, r.jersey_number, p.first_name, p.last_name, x.games,
    (select count(*)::int from public.matches m
      where m.division_id = player_totals.division and m.status = 'finished'
        and t.id in (m.home_team_id, m.away_team_id)),
    x.points, x.points_games, x.made_1, x.made_1_games, x.made_2, x.made_2_games,
    x.made_3, x.made_3_games, x.fouls, x.fouls_games
  from totals x
  join public.players p on p.id = x.player_id
  -- The current team; whoever left the division keeps the last one they played for.
  left join public.roster_entries c on c.player_id = x.player_id
    and c.division_id = player_totals.division and c.active
  join public.teams t on t.id = coalesce(c.team_id, x.last_team)
  join public.roster_entries r on r.team_id = t.id and r.player_id = x.player_id
$$;

-- The first ten of each category; players level on the value share the place.
create function private.leaders(division uuid)
returns table (category text, "position" int, player_id uuid, team_id uuid,
  value numeric, games int, known_games int)
language sql stable security definer set search_path = '' as $$
  with candidates as (
    select c.category, t.player_id, t.team_id, c.value, t.games, c.known_games
    from private.player_totals(leaders.division) t
    cross join lateral (values
      -- An average needs at least half of the games of the team.
      ('points_average',
        case when t.games >= ceil(t.team_games / 2.0)
          then round(t.points::numeric / nullif(t.points_games, 0), 1) end, t.points_games),
      ('points', t.points::numeric, t.points_games),
      ('made_3', t.made_3::numeric, t.made_3_games),
      ('made_2', t.made_2::numeric, t.made_2_games),
      ('made_1', t.made_1::numeric, t.made_1_games)
    ) as c (category, value, known_games)
    where c.value > 0
  ), ranked as (
    select *, rank() over (partition by category order by value desc)::int as place
    from candidates
  )
  select category, place, player_id, team_id, value, games, known_games
  from ranked where place <= 10
$$;

revoke all on function private.player_totals(uuid), private.leaders(uuid) from public;

create function public.get_player_stats(division uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d public.divisions;
begin
  select * into d from public.divisions where id = division;
  if d.id is null or not private.is_member(d.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'modality', (select c.modality from public.competitions c where c.id = d.competition_id),
    'players', (select coalesce(jsonb_agg(jsonb_build_object(
        'player_id', t.player_id, 'team_id', t.team_id, 'team_name', t.team_name,
        'jersey', t.jersey, 'name', trim(t.first_name || ' ' || t.last_name),
        'games', t.games,
        'points', t.points, 'points_games', t.points_games,
        'points_average', round(t.points::numeric / nullif(t.points_games, 0), 1),
        'made_1', t.made_1, 'made_1_games', t.made_1_games,
        'made_1_average', round(t.made_1::numeric / nullif(t.made_1_games, 0), 1),
        'made_2', t.made_2, 'made_2_games', t.made_2_games,
        'made_2_average', round(t.made_2::numeric / nullif(t.made_2_games, 0), 1),
        'made_3', t.made_3, 'made_3_games', t.made_3_games,
        'made_3_average', round(t.made_3::numeric / nullif(t.made_3_games, 0), 1),
        'fouls', t.fouls, 'fouls_games', t.fouls_games,
        'fouls_average', round(t.fouls::numeric / nullif(t.fouls_games, 0), 1)
      ) order by t.first_name, t.last_name), '[]')
      from private.player_totals(d.id) t),
    'leaders', (select coalesce(jsonb_agg(jsonb_build_object(
        'category', l.category, 'position', l.position, 'player_id', l.player_id,
        'value', l.value, 'games', l.games, 'known_games', l.known_games
      ) order by l.category, l.position, p.first_name, p.last_name), '[]')
      from private.leaders(d.id) l join public.players p on p.id = l.player_id));
end $$;

-- Without an account: no photos, and last names abbreviated when the division says so.
create function public.public_leaders(league_slug text)
returns table (division_id uuid, category text, "position" int, team_id uuid,
  player_name text, value numeric, games int)
language sql stable security definer set search_path = '' as $$
  select d.id, l.category, l.position, l.team_id,
    trim(p.first_name || ' ' || case
      when d.abbreviate_player_names and p.last_name <> '' then left(p.last_name, 1) || '.'
      else p.last_name end),
    l.value, l.games
  from public.organizations o
  join public.divisions d on d.organization_id = o.id
  cross join lateral private.leaders(d.id) l
  join public.players p on p.id = l.player_id
  where o.slug = league_slug
  order by d.id, l.category, l.position
$$;

-- Who played in a finished match, fixed by the organizer. Whoever has a basket or a
-- foul counts anyway.
create function public.correct_attendance(
  match uuid, expected_revision int, players uuid[], reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  wanted uuid[];
  previous uuid[];
begin
  select * into m from public.matches where id = match;
  if m.id is null or not private.can_manage(m.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  wanted := array(select r.player_id from public.roster_entries r
    where r.organization_id = m.organization_id
      and r.team_id in (m.home_team_id, m.away_team_id) and r.player_id = any (players)
    order by 1);
  previous := array(select a.player_id from public.match_attendance a
    where a.match_id = m.id order by 1);
  -- Nothing to change, or a retry of a change that already went through.
  if m.status = 'finished' and wanted = previous then
    return;
  end if;
  m := private.lock_for_correction(match, expected_revision, reason);
  delete from public.match_attendance a where a.match_id = m.id;
  insert into public.match_attendance (organization_id, match_id, team_id, player_id)
    select m.organization_id, m.id, r.team_id, r.player_id from public.roster_entries r
    where r.organization_id = m.organization_id
      and r.team_id in (m.home_team_id, m.away_team_id) and r.player_id = any (wanted);
  perform private.compute_stats(m.id);
  update public.matches set revision = revision + 1 where id = m.id;
  insert into public.audit_log
    (organization_id, actor_id, table_name, row_id, action, old_data, new_data)
  values (m.organization_id, auth.uid(), 'matches', m.id, 'attendance',
    jsonb_build_object('players', previous),
    jsonb_build_object('players', wanted, 'reason', trim(reason)));
end $$;

revoke all on function public.get_player_stats(uuid), public.public_leaders(text),
  public.correct_attendance(uuid, int, uuid[], text) from public, anon;
grant execute on function public.get_player_stats(uuid),
  public.correct_attendance(uuid, int, uuid[], text) to authenticated;
grant execute on function public.public_leaders(text) to anon, authenticated;

-- The sheet also lists whoever is marked as present but has since left the team.
create or replace function public.get_sheet(match uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = match;
  if m.id is null or not coalesce(private.is_organizer(m.organization_id)
      or (private.is_member(m.organization_id) and m.scorer_user_id = auth.uid()), false) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'match_id', m.id, 'status', m.status, 'revision', m.revision,
    'writable', private.org_is_writable(m.organization_id),
    'organizer', private.is_organizer(m.organization_id),
    'modality', (select c.modality from public.divisions d
      join public.competitions c on c.id = d.competition_id where d.id = m.division_id),
    'rules', private.match_rules(m),
    'home', (select jsonb_build_object('id', id, 'name', name)
      from public.teams where id = m.home_team_id),
    'away', (select jsonb_build_object('id', id, 'name', name)
      from public.teams where id = m.away_team_id),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('team_id', r.team_id,
        'player_id', p.id, 'jersey', r.jersey_number,
        'name', trim(p.first_name || ' ' || p.last_name))), '[]')
      from public.roster_entries r join public.players p on p.id = r.player_id
      where r.organization_id = m.organization_id
        and r.team_id in (m.home_team_id, m.away_team_id)
        and (r.active or exists (select 1 from public.match_events e
          where e.match_id = m.id and e.player_id = p.id)
          or exists (select 1 from public.match_attendance x
            where x.match_id = m.id and x.player_id = p.id))),
    'attendance', (select coalesce(jsonb_agg(player_id), '[]')
      from public.match_attendance a where a.match_id = m.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind,
        'team_id', team_id, 'player_id', player_id, 'points', points, 'period', period,
        'voided_event_id', voided_event_id) order by server_seq), '[]')
      from public.match_events e where e.match_id = m.id and e.state = 'applied'));
end $$;
