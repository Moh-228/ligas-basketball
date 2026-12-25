-- Phase 5, part 2: winners advance, series, third place and corrections. The
-- bracket is rebuilt from its closed games by a trigger, like the standings.

alter table public.playoff_series
  -- Chosen by the organizer when the games leave no winner.
  add column decided_team_id uuid check (decided_team_id in (home_team_id, away_team_id)),
  -- A correction changed who should be here, but the series had already started.
  add column needs_review boolean not null default false;

-- The order the organizer gave to teams level across groups.
alter table public.playoff_brackets add column chosen uuid[] not null default '{}';

-- State of a series --------------------------------------------------------------

-- Someone opened the sheet, captured or closed one of its games.
create function private.series_started(series uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.matches m
    where m.playoff_series_id = series
      and (m.status <> 'scheduled' or private.has_capture(m.id)
        or exists (select 1 from public.match_captures c where c.match_id = m.id)))
$$;

-- Who has won the needed games, counting them in order. A game nobody showed up to
-- counts for no one.
create function private.games_winner(series uuid, needed int, up_to int)
returns uuid language sql stable security definer set search_path = '' as $$
  select w.team from (
    select g.team, g.series_game,
      count(*) over (partition by g.team order by g.series_game) as wins
    from (
      select m.series_game, case
          when m.status = 'finished' and m.home_score > m.away_score then m.home_team_id
          when m.status = 'finished' and m.away_score > m.home_score then m.away_team_id
          when m.status = 'forfeit' and not m.forfeit_home then m.home_team_id
          when m.status = 'forfeit' and not m.forfeit_away then m.away_team_id
        end as team
      from public.matches m
      where m.playoff_series_id = series and m.series_game <= up_to) g
    where g.team is not null) w
  where w.wins = needed
  order by w.series_game limit 1
$$;

-- Rebuilds every series of a bracket from the first round on. Safe to repeat.
create function private.advance_playoffs(division uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions;
  b public.playoff_brackets;
  s public.playoff_series;
  series_id uuid;
  games int;
  needed int;
  final_round int;
  home uuid;
  away uuid;
  feeder record;
  review boolean;
  natural_winner uuid;
  decided uuid;
  first_two uuid;
  third_needed boolean;
  g int;
begin
  perform pg_advisory_xact_lock(hashtextextended(division::text, 1));
  select * into d from public.divisions where id = division;
  -- Nothing to do while the division or its league is being deleted.
  if d.id is null or not exists (select 1 from public.organizations o
      where o.id = d.organization_id) then
    return;
  end if;
  select * into b from public.playoff_brackets x where x.division_id = d.id;
  if b.division_id is null then
    return;
  end if;
  games := d.series_length;
  needed := case games when 3 then 2 else 1 end;
  select max(x.round) into final_round from public.playoff_series x where x.division_id = d.id;

  for series_id in select x.id from public.playoff_series x where x.division_id = d.id
      order by x.round, x.is_third_place, x.position loop
    select * into s from public.playoff_series x where x.id = series_id;
    home := s.home_team_id;
    away := s.away_team_id;

    if s.is_third_place then
      -- The losers of the semifinals.
      home := null;
      away := null;
      for feeder in select x.position, case
            when x.winner_team_id = x.home_team_id then x.away_team_id
            when x.winner_team_id = x.away_team_id then x.home_team_id end as loser
          from public.playoff_series x
          where x.division_id = d.id and x.round = final_round - 1 and not x.is_third_place loop
        if feeder.position = 1 then home := feeder.loser; else away := feeder.loser; end if;
      end loop;
    else
      -- A slot without a series behind it holds a team with a bye.
      for feeder in select x.position, x.winner_team_id from public.playoff_series x
          where x.next_series_id = s.id loop
        if feeder.position % 2 = 1 then
          home := feeder.winner_team_id;
        else
          away := feeder.winner_team_id;
        end if;
      end loop;
    end if;

    review := false;
    if (home, away) is distinct from (s.home_team_id, s.away_team_id) then
      if private.series_started(s.id) then
        -- What was played stays; the organizer is told.
        review := true;
      else
        if home is null or away is null then
          delete from public.matches m where m.playoff_series_id = s.id;
        end if;
        update public.playoff_series x set
            home_team_id = home, away_team_id = away,
            home_seed = array_position(b.seeds, home), away_seed = array_position(b.seeds, away),
            winner_team_id = null, decided_team_id = null
          where x.id = s.id
          returning * into s;
        -- Untouched games keep their date, venue and scorer.
        update public.matches m set
            home_team_id = case when (m.series_game = 2) = (s.home_seed < s.away_seed)
              then s.away_team_id else s.home_team_id end,
            away_team_id = case when (m.series_game = 2) = (s.home_seed < s.away_seed)
              then s.home_team_id else s.away_team_id end
          where m.playoff_series_id = s.id;
      end if;
    end if;

    natural_winner := null;
    decided := null;
    if s.home_team_id is not null and s.away_team_id is not null then
      for g in 1..needed loop
        insert into public.matches (organization_id, division_id, playoff_series_id, series_game,
            home_team_id, away_team_id)
          values (d.organization_id, d.id, s.id, g,
            case when (g = 2) = (s.home_seed < s.away_seed)
              then s.away_team_id else s.home_team_id end,
            case when (g = 2) = (s.home_seed < s.away_seed)
              then s.home_team_id else s.away_team_id end)
          on conflict (playoff_series_id, series_game) do nothing;
      end loop;

      -- The third game only exists when the first two leave nobody with two wins.
      if games = 3 then
        first_two := private.games_winner(s.id, needed, 2);
        third_needed := first_two is null and not exists (select 1 from public.matches m
          where m.playoff_series_id = s.id and m.series_game <= 2
            and m.status in ('scheduled', 'in_progress'));
        if third_needed then
          insert into public.matches (organization_id, division_id, playoff_series_id,
              series_game, home_team_id, away_team_id)
            values (d.organization_id, d.id, s.id, 3,
              case when s.home_seed < s.away_seed then s.home_team_id else s.away_team_id end,
              case when s.home_seed < s.away_seed then s.away_team_id else s.home_team_id end)
            on conflict (playoff_series_id, series_game) do nothing;
        else
          delete from public.matches m where m.playoff_series_id = s.id and m.series_game = 3
            and m.status = 'scheduled' and not private.has_capture(m.id)
            and not exists (select 1 from public.match_captures c where c.match_id = m.id);
        end if;
      end if;

      natural_winner := private.games_winner(s.id, needed, 3);
      -- A decision only lasts while the games give no winner and none is pending.
      if natural_winner is null and not exists (select 1 from public.matches m
          where m.playoff_series_id = s.id and m.status in ('scheduled', 'in_progress')) then
        decided := s.decided_team_id;
      end if;
    end if;

    update public.playoff_series x set winner_team_id = coalesce(natural_winner, decided),
        decided_team_id = decided, needs_review = review
      where x.id = s.id;
  end loop;
end $$;

create function private.on_playoff_result() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o public.matches := case when tg_op = 'INSERT' then null else old end;
  n public.matches := case when tg_op = 'DELETE' then null else new end;
begin
  if coalesce(n.playoff_series_id, o.playoff_series_id) is null then
    return null;
  end if;
  -- Only closed games move the bracket; its own changes are to games not yet played.
  if (coalesce(o.status in ('finished', 'forfeit'), false)
        or coalesce(n.status in ('finished', 'forfeit'), false))
      and (o.status, o.home_score, o.away_score, o.forfeit_home, o.forfeit_away)
        is distinct from
          (n.status, n.home_score, n.away_score, n.forfeit_home, n.forfeit_away) then
    perform private.advance_playoffs(coalesce(n.division_id, o.division_id));
  end if;
  return null;
end $$;

create trigger matches_playoff_advance after insert or update or delete on public.matches
  for each row execute function private.on_playoff_result();

-- What a change would do ----------------------------------------------------------

create function private.bracket_options(d public.divisions, b public.playoff_brackets)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object(
    'qualifiers', d.playoff_qualifiers, 'per_group', d.qualifiers_per_group,
    'allow_byes', d.playoff_allow_byes, 'series_length', d.series_length,
    'third_place', d.third_place_match, 'order', to_jsonb(b.chosen)))
$$;

-- Whether the table no longer gives the seeding the bracket was made with.
create function private.current_seeding(d public.divisions, b public.playoff_brackets)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  plan jsonb;
begin
  if b.method <> 'standings' then
    return null;
  end if;
  plan := private.plan_playoffs(d, private.bracket_options(d, b));
  return jsonb_build_object(
    'seeds', (select coalesce(jsonb_agg(value -> 'team_id' order by (value ->> 'seed')::int), '[]')
      from jsonb_array_elements(plan -> 'seeds')),
    'tied', exists (select 1 from jsonb_array_elements(plan -> 'problems')
      where value ->> 'code' in ('tie', 'cross_tie')));
end $$;

create function private.table_changed(d public.divisions, b public.playoff_brackets)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((c.now ->> 'tied')::boolean or c.now -> 'seeds' <> to_jsonb(b.seeds), false)
  from (select private.current_seeding(d, b) as now) c
$$;

create function private.bracket_state(division uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  d public.divisions;
  b public.playoff_brackets;
begin
  select * into d from public.divisions where id = division;
  select * into b from public.playoff_brackets x where x.division_id = division;
  if b.division_id is null then
    return null;
  end if;
  return jsonb_build_object(
    'seeding', private.current_seeding(d, b),
    'series', (select coalesce(jsonb_object_agg(s.id, jsonb_build_object(
        'winner', s.winner_team_id, 'home', s.home_team_id, 'away', s.away_team_id,
        'review', s.needs_review)), '{}')
      from public.playoff_series s where s.division_id = division));
end $$;

-- Raising undoes the whole change, so it only happens once the person accepts it.
create function private.warn_bracket(division uuid, before jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  after jsonb := private.bracket_state(division);
  found_changes text[] := '{}';
begin
  if before is null then
    return;
  end if;
  if before -> 'seeding' is distinct from after -> 'seeding' then
    found_changes := found_changes || 'table'::text;
  end if;
  if exists (select 1 from jsonb_each(before -> 'series') s
      where s.value -> 'winner' is distinct from after -> 'series' -> s.key -> 'winner') then
    found_changes := found_changes || 'winner'::text;
  end if;
  if exists (select 1 from jsonb_each(before -> 'series') s,
        unnest(array['home', 'away']) as side
      where s.value ->> side is not null
        and s.value ->> side is distinct from after -> 'series' -> s.key ->> side) then
    found_changes := found_changes || 'teams'::text;
  end if;
  if exists (select 1 from jsonb_each(before -> 'series') s
      where not (s.value ->> 'review')::boolean
        and (after -> 'series' -> s.key ->> 'review')::boolean) then
    found_changes := found_changes || 'review'::text;
  end if;
  if cardinality(found_changes) > 0 then
    raise exception 'playoffs would change: %', array_to_string(found_changes, ',');
  end if;
end $$;

create function private.match_division(match uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select division_id from public.matches where id = match
$$;

-- The functions that change a closed result keep their work; the public ones now
-- also stop when the bracket would change and nobody confirmed it.
alter function public.correct_match(uuid, int, jsonb, text) set schema private;
alter function public.change_to_forfeit(uuid, int, boolean, boolean, text) set schema private;
alter function public.cancel_forfeit(uuid) set schema private;
alter function public.resolve_held(uuid, uuid, boolean, uuid) set schema private;
alter function public.generate_playoffs(uuid, jsonb, boolean) set schema private;
revoke all on function private.correct_match(uuid, int, jsonb, text),
  private.change_to_forfeit(uuid, int, boolean, boolean, text), private.cancel_forfeit(uuid),
  private.resolve_held(uuid, uuid, boolean, uuid),
  private.generate_playoffs(uuid, jsonb, boolean)
  from public, anon, authenticated;

create function public.correct_match(
  match uuid, expected_revision int, items jsonb, reason text, confirmed boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  division uuid := private.match_division(match);
  before jsonb := private.bracket_state(division);
begin
  perform private.correct_match(match, expected_revision, items, reason);
  if not confirmed then
    perform private.warn_bracket(division, before);
  end if;
end $$;

create function public.change_to_forfeit(
  match uuid, expected_revision int, home_absent boolean, away_absent boolean, reason text,
  confirmed boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  division uuid := private.match_division(match);
  before jsonb := private.bracket_state(division);
begin
  perform private.change_to_forfeit(match, expected_revision, home_absent, away_absent, reason);
  if not confirmed then
    perform private.warn_bracket(division, before);
  end if;
end $$;

create function public.cancel_forfeit(match uuid, confirmed boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  division uuid := private.match_division(match);
  before jsonb := private.bracket_state(division);
begin
  perform private.cancel_forfeit(match);
  if not confirmed then
    perform private.warn_bracket(division, before);
  end if;
end $$;

create function public.resolve_held(
  match uuid, held_device uuid, use_it boolean, device uuid, confirmed boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  division uuid := private.match_division(match);
  before jsonb := private.bracket_state(division);
begin
  perform private.resolve_held(match, held_device, use_it, device);
  if not confirmed then
    perform private.warn_bracket(division, before);
  end if;
end $$;

-- Organizer actions on the bracket ------------------------------------------------

create function public.generate_playoffs(
  division uuid, options jsonb, confirm_missing boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.generate_playoffs(division, options, confirm_missing);
  update public.playoff_brackets b set chosen =
      array(select value::uuid from jsonb_array_elements_text(coalesce(options -> 'order', '[]')))
    where b.division_id = generate_playoffs.division and b.method = 'standings';
end $$;

-- Makes the bracket again from the current table, with the same options. Series
-- that keep their teams keep date, venue and scorer.
create function public.regenerate_playoffs(division uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions := private.managed_division(division);
  b public.playoff_brackets;
  planned jsonb;
begin
  select * into b from public.playoff_brackets x where x.division_id = d.id;
  if b.division_id is null or b.method <> 'standings' then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if private.playoffs_started(d.id) then
    raise exception 'the playoffs already started';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'teams', jsonb_build_array(least(m.home_team_id, m.away_team_id),
        greatest(m.home_team_id, m.away_team_id)),
      'game', m.series_game, 'venue', m.venue_id, 'at', m.scheduled_at,
      'scorer', m.scorer_user_id)), '[]') into planned
    from public.matches m where m.division_id = d.id and m.playoff_series_id is not null;

  perform public.delete_playoffs(d.id);
  -- Missing games between teams were already accepted when it was first made.
  perform public.generate_playoffs(d.id, private.bracket_options(d, b), true);

  update public.matches m set venue_id = p.venue, scheduled_at = p.at,
      scorer_user_id = (select s.user_id from public.memberships s
        where s.organization_id = m.organization_id and s.user_id = p.scorer
          and s.status = 'active')
    from jsonb_to_recordset(planned)
      as p(teams jsonb, game int, venue uuid, at timestamptz, scorer uuid)
    where m.division_id = d.id and m.playoff_series_id is not null and m.series_game = p.game
      and p.teams = jsonb_build_array(least(m.home_team_id, m.away_team_id),
        greatest(m.home_team_id, m.away_team_id));
end $$;

-- For a series whose games are all closed without a winner, such as when neither
-- team showed up.
create function public.decide_series(
  series uuid, team uuid, reason text, confirmed boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  s public.playoff_series;
  d public.divisions;
  before jsonb;
begin
  select * into s from public.playoff_series x where x.id = series;
  if s.id is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  d := private.managed_division(s.division_id);
  select * into s from public.playoff_series x where x.id = series;
  if s.decided_team_id = team then
    return; -- a repeated request
  end if;
  if coalesce(trim(reason), '') = '' then
    raise exception 'a reason is required';
  end if;
  if team is null or s.home_team_id is null or s.away_team_id is null
      or team not in (s.home_team_id, s.away_team_id)
      or (s.winner_team_id is not null and s.decided_team_id is null)
      or exists (select 1 from public.matches m
        where m.playoff_series_id = s.id and m.status in ('scheduled', 'in_progress')) then
    raise exception 'this series cannot be decided by hand';
  end if;
  before := private.bracket_state(d.id);
  update public.playoff_series x set decided_team_id = team where x.id = s.id;
  insert into public.audit_log
    (organization_id, actor_id, table_name, row_id, action, new_data)
  values (d.organization_id, auth.uid(), 'playoffs', s.id, 'series_decided',
    jsonb_build_object('team', team, 'reason', trim(reason)));
  perform private.advance_playoffs(d.id);
  -- Changing an earlier decision can move later series.
  if s.decided_team_id is not null and not confirmed then
    perform private.warn_bracket(d.id, before);
  end if;
end $$;

-- App ----------------------------------------------------------------------------

create or replace function public.get_playoffs(division uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d public.divisions;
  b public.playoff_brackets;
  manage boolean;
begin
  select * into d from public.divisions where id = division;
  if d.id is null or not private.is_member(d.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into b from public.playoff_brackets x where x.division_id = d.id;
  manage := private.can_manage(d.organization_id);
  return jsonb_build_object(
    'format', d.format,
    'can_edit', manage,
    'teams', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name)
        order by name), '[]') from public.teams t where t.division_id = d.id),
    'group_count', (select count(*) from public.groups g where g.division_id = d.id),
    'min_group', (select coalesce(min(n), 0) from (select count(*) as n
      from public.group_teams h where h.division_id = d.id group by h.group_id) x),
    -- Matches added by hand, which an elimination bracket ignores.
    'loose_matches', case when d.format = 'single_elimination' then
      (select count(*) from public.matches m
        where m.division_id = d.id and m.playoff_series_id is null) else 0 end,
    'bracket', case when b.division_id is null then null else jsonb_build_object(
      'method', b.method,
      'size', b.size,
      'started', private.playoffs_started(d.id),
      'stale', private.table_changed(d, b),
      'series_length', d.series_length,
      'seeds', (select coalesce(jsonb_agg(jsonb_build_object('seed', u.n, 'team_id', t.id,
          'name', t.name) order by u.n), '[]')
        from unnest(b.seeds) with ordinality as u (team, n)
        join public.teams t on t.id = u.team),
      'series', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'round', s.round, 'position', s.position,
          'is_third_place', s.is_third_place,
          'home_team_id', s.home_team_id, 'home_seed', s.home_seed, 'home_name', h.name,
          'away_team_id', s.away_team_id, 'away_seed', s.away_seed, 'away_name', a.name,
          'winner_team_id', s.winner_team_id,
          'decided', s.decided_team_id is not null,
          'needs_review', s.needs_review,
          'can_decide', manage and s.home_team_id is not null and s.away_team_id is not null
            and (s.winner_team_id is null or s.decided_team_id is not null)
            and not exists (select 1 from public.matches m where m.playoff_series_id = s.id
              and m.status in ('scheduled', 'in_progress')),
          'matches', (select coalesce(jsonb_agg(jsonb_build_object(
              'match_id', m.id, 'game', m.series_game, 'status', m.status,
              'home_name', mh.name, 'away_name', ma.name,
              'home_score', m.home_score, 'away_score', m.away_score,
              'local_date', to_char(m.scheduled_at at time zone o.timezone, 'YYYY-MM-DD'),
              'local_time', to_char(m.scheduled_at at time zone o.timezone, 'HH24:MI'))
              order by m.series_game), '[]')
            from public.matches m
            join public.organizations o on o.id = m.organization_id
            join public.teams mh on mh.id = m.home_team_id
            join public.teams ma on ma.id = m.away_team_id
            where m.playoff_series_id = s.id))
          order by s.round, s.is_third_place, s.position), '[]')
        from public.playoff_series s
        left join public.teams h on h.id = s.home_team_id
        left join public.teams a on a.id = s.away_team_id
        where s.division_id = d.id)) end);
end $$;

revoke all on function private.series_started(uuid), private.games_winner(uuid, int, int),
  private.advance_playoffs(uuid), private.on_playoff_result(),
  private.bracket_options(public.divisions, public.playoff_brackets),
  private.current_seeding(public.divisions, public.playoff_brackets),
  private.table_changed(public.divisions, public.playoff_brackets),
  private.bracket_state(uuid), private.warn_bracket(uuid, jsonb), private.match_division(uuid)
  from public;

do $$
declare f text;
begin
  foreach f in array array['correct_match(uuid, int, jsonb, text, boolean)',
    'change_to_forfeit(uuid, int, boolean, boolean, text, boolean)',
    'cancel_forfeit(uuid, boolean)', 'resolve_held(uuid, uuid, boolean, uuid, boolean)',
    'generate_playoffs(uuid, jsonb, boolean)', 'regenerate_playoffs(uuid)',
    'decide_series(uuid, uuid, text, boolean)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Brackets made and games played before this migration.
select private.advance_playoffs(division_id) from public.playoff_brackets;
