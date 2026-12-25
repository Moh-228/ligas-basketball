-- Phase 4, part 1: standings and tiebreakers. The table of a division is rebuilt
-- from its closed matches by triggers, so no write path can forget to do it.

alter table public.standings
  -- Which criterion placed the team above or below the ones level on the primary key.
  add column tiebreaker text
    check (tiebreaker in ('head_to_head', 'point_diff', 'points_for', 'manual')),
  -- Still level after every criterion.
  add column tied boolean not null default false;

-- The order can change, but every criterion stays in it.
alter table public.divisions add constraint tiebreakers_complete check (
  cardinality(tiebreakers) = 3
  and tiebreakers @> array['head_to_head', 'point_diff', 'points_for']);

-- What the organizer decided for a tie that no criterion breaks.
create table public.standing_decisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  division_id uuid not null,
  team_ids uuid[] not null check (cardinality(team_ids) > 1),
  -- The numbers of those teams when it was decided; it lapses if they change.
  snapshot jsonb not null,
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, division_id)
    references public.divisions (organization_id, id) on delete cascade
);
create index on public.standing_decisions (division_id);

alter table public.standing_decisions enable row level security;
revoke all on public.standing_decisions from anon, authenticated;
grant select on public.standing_decisions to authenticated;
create policy member_read on public.standing_decisions for select to authenticated
  using (private.is_member(organization_id));
create trigger keep_organization before update on public.standing_decisions
  for each row execute function private.keep_organization();

-- Calculation --------------------------------------------------------------------

-- One row per team and closed match that counts for the table. Playoff matches and
-- matches between different groups do not. In 3x3 the table points are the wins.
create function private.team_results(division uuid)
returns table (team_id uuid, opponent_id uuid, points_for int, points_against int,
  won boolean, table_points int, absent boolean)
language sql stable security definer set search_path = '' as $$
  select s.team, s.opponent, s.own_score, s.other_score, s.won,
    case
      when c.modality = '3x3' then s.won::int
      when s.won then coalesce((c.rules ->> 'win_points')::int, 2)
      when s.absent then coalesce((c.rules ->> 'forfeit_points')::int, 0)
      else coalesce((c.rules ->> 'loss_points')::int, 1)
    end,
    s.absent
  from public.divisions d
  join public.competitions c on c.id = d.competition_id
  join public.matches m on m.division_id = d.id
    and m.status in ('finished', 'forfeit') and m.playoff_series_id is null
  cross join lateral (values
    (m.home_team_id, m.away_team_id, m.home_score, m.away_score,
      case when m.status = 'forfeit' then m.forfeit_away and not m.forfeit_home
        else m.home_score > m.away_score end, m.forfeit_home),
    (m.away_team_id, m.home_team_id, m.away_score, m.home_score,
      case when m.status = 'forfeit' then m.forfeit_home and not m.forfeit_away
        else m.away_score > m.home_score end, m.forfeit_away)
  ) as s (team, opponent, own_score, other_score, won, absent)
  where d.id = team_results.division
    and (d.format = 'round_robin' or (d.format = 'groups_playoffs' and exists (
      select 1 from public.group_teams h
      join public.group_teams a on a.group_id = h.group_id and a.team_id = m.away_team_id
      where h.team_id = m.home_team_id)))
$$;

-- The numbers of every team that appears in a table of the division.
create function private.team_totals(division uuid)
returns table (team_id uuid, group_id uuid, name text, played int, wins int, losses int,
  forfeits int, points_for int, points_against int, table_points int)
language sql stable security definer set search_path = '' as $$
  select t.id, g.group_id, t.name, count(r.team_id)::int,
    count(*) filter (where r.won)::int,
    count(*) filter (where not r.won)::int,
    count(*) filter (where r.absent)::int,
    coalesce(sum(r.points_for), 0)::int, coalesce(sum(r.points_against), 0)::int,
    coalesce(sum(r.table_points), 0)::int
  from public.divisions d
  join public.teams t on t.division_id = d.id
  left join public.group_teams g on g.team_id = t.id and d.format = 'groups_playoffs'
  left join private.team_results(d.id) r on r.team_id = t.id
  where d.id = team_totals.division
    -- Without a group there is no table to be in.
    and (d.format = 'round_robin' or (d.format = 'groups_playoffs' and g.group_id is not null))
  group by t.id, g.group_id, t.name
$$;

-- Orders teams level on table points. Returns blocks from first to last as
-- [{"teams": [uuid], "by": criterion}]; a block with several teams is still tied.
-- When a criterion splits the block, each part starts again from the first one.
create function private.break_tie(division uuid, block uuid[], criteria text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  criterion text;
  parts jsonb;
  part jsonb;
  item jsonb;
  members uuid[];
  found_blocks jsonb := '[]';
  uneven boolean;
begin
  if cardinality(block) = 1 then
    return jsonb_build_array(jsonb_build_object('teams', block, 'by', null));
  end if;

  foreach criterion in array criteria loop
    if criterion = 'head_to_head' then
      -- Only when every pair has met the same number of times.
      select min(n) = 0 or min(n) <> max(n) into uneven from (
        select count(r.team_id) as n
        from unnest(block) as a (team)
        join unnest(block) as b (team) on a.team <> b.team
        left join private.team_results(division) r
          on r.team_id = a.team and r.opponent_id = b.team
        group by a.team, b.team) pairs;
      continue when uneven;
    end if;

    select jsonb_agg(v.teams order by v.value desc) into parts from (
      select x.value, jsonb_agg(x.team) as teams from (
        select t.team_id as team,
          case criterion
            when 'head_to_head' then (select coalesce(sum(r.table_points), 0)
              from private.team_results(division) r
              where r.team_id = t.team_id and r.opponent_id = any (block))
            when 'point_diff' then t.points_for - t.points_against
            else t.points_for
          end as value
        from private.team_totals(division) t where t.team_id = any (block)) x
      group by x.value) v;

    continue when jsonb_array_length(parts) < 2;

    for part in select value from jsonb_array_elements(parts) loop
      members := array(select value::uuid from jsonb_array_elements_text(part));
      for item in select value
          from jsonb_array_elements(private.break_tie(division, members, criteria)) loop
        if item ->> 'by' is null and jsonb_array_length(item -> 'teams') = 1 then
          item := jsonb_set(item, '{by}', to_jsonb(criterion));
        end if;
        found_blocks := found_blocks || item;
      end loop;
    end loop;
    return found_blocks;
  end loop;

  return jsonb_build_array(jsonb_build_object('by', null, 'teams',
    (select jsonb_agg(t.team_id order by t.name, t.team_id)
      from private.team_totals(division) t where t.team_id = any (block))));
end $$;

-- What a manual decision depends on.
create function private.tie_snapshot(division uuid, teams uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_agg(jsonb_build_array(t.team_id, t.group_id, t.played, t.wins, t.table_points,
    t.points_for, t.points_against) order by t.team_id)
  from private.team_totals(division) t where t.team_id = any (teams)
$$;

create function private.recompute_standings(division uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions;
  level record;
  item jsonb;
  members uuid[];
  decision public.standing_decisions;
  used uuid[] := '{}';
  place int;
  current_group uuid;
  team uuid;
  is_tied boolean;
begin
  -- Two matches closing at once take turns, so neither is left out.
  perform pg_advisory_xact_lock(hashtextextended(division::text, 0));
  select * into d from public.divisions where id = division;
  -- Nothing to do while the division or its league is being deleted.
  if d.id is null or not exists (select 1 from public.organizations o
      where o.id = d.organization_id) then
    return;
  end if;
  delete from public.standings s where s.division_id = d.id;

  for level in
    select t.group_id, t.table_points, array_agg(t.team_id) as teams
    from private.team_totals(d.id) t
    group by t.group_id, t.table_points
    order by t.group_id, t.table_points desc
  loop
    if place is null or current_group is distinct from level.group_id then
      current_group := level.group_id;
      place := 1;
    end if;
    for item in select value from jsonb_array_elements(
        private.break_tie(d.id, level.teams, d.tiebreakers)) loop
      members := array(select value::uuid from jsonb_array_elements_text(item -> 'teams'));
      decision := null;
      is_tied := false;
      if cardinality(members) > 1 then
        select * into decision from public.standing_decisions s
          where s.division_id = d.id and s.team_ids @> members and s.team_ids <@ members
            and s.snapshot = private.tie_snapshot(d.id, members)
          order by s.created_at desc limit 1;
        if decision.id is not null then
          members := decision.team_ids;
          used := used || decision.id;
        else
          -- Before anyone plays there is nothing to resolve.
          is_tied := exists (select 1 from private.team_totals(d.id) t
            where t.team_id = any (members) and t.played > 0);
        end if;
      end if;

      foreach team in array members loop
        insert into public.standings (organization_id, division_id, group_id, team_id, position,
            played, wins, losses, forfeits, points_for, points_against, table_points,
            tiebreaker, tied)
          select d.organization_id, d.id, t.group_id, t.team_id, place,
            t.played, t.wins, t.losses, t.forfeits, t.points_for, t.points_against,
            t.table_points,
            case when decision.id is not null then 'manual' else item ->> 'by' end,
            is_tied
          from private.team_totals(d.id) t where t.team_id = team;
        -- A decided block is numbered one by one; a tied one shares the place.
        if decision.id is not null then
          place := place + 1;
        end if;
      end loop;
      if decision.id is null then
        place := place + cardinality(members);
      end if;
    end loop;
  end loop;

  delete from public.standing_decisions s where s.division_id = d.id and s.id <> all (used);
end $$;

-- Triggers -----------------------------------------------------------------------

create function private.on_match_result() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (old.status, old.home_score, old.away_score, old.home_team_id,
        old.away_team_id, old.forfeit_home, old.forfeit_away, old.playoff_series_id)
      is not distinct from (new.status, new.home_score, new.away_score, new.home_team_id,
        new.away_team_id, new.forfeit_home, new.forfeit_away, new.playoff_series_id) then
    return null;
  end if;
  if (tg_op <> 'INSERT' and old.status in ('finished', 'forfeit'))
      or (tg_op <> 'DELETE' and new.status in ('finished', 'forfeit')) then
    perform private.recompute_standings(
      case when tg_op = 'DELETE' then old.division_id else new.division_id end);
  end if;
  return null;
end $$;

create function private.on_division_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.recompute_standings(
    case when tg_op = 'DELETE' then old.division_id else new.division_id end);
  return null;
end $$;

create function private.on_division_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.recompute_standings(new.id);
  return null;
end $$;

create function private.on_rules_change() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.recompute_standings(d.id)
    from public.divisions d where d.competition_id = new.id;
  return null;
end $$;

create trigger matches_standings after insert or update or delete on public.matches
  for each row execute function private.on_match_result();
create trigger teams_standings after insert or delete or update of name on public.teams
  for each row execute function private.on_division_change();
create trigger group_teams_standings after insert or update or delete on public.group_teams
  for each row execute function private.on_division_change();
create trigger divisions_standings after update of tiebreakers, format on public.divisions
  for each row execute function private.on_division_settings();
create trigger competitions_standings after update of rules on public.competitions
  for each row execute function private.on_rules_change();

revoke all on function private.team_results(uuid), private.team_totals(uuid),
  private.break_tie(uuid, uuid[], text[]), private.tie_snapshot(uuid, uuid[]),
  private.recompute_standings(uuid), private.on_match_result(), private.on_division_change(),
  private.on_division_settings(), private.on_rules_change()
  from public;

-- App ----------------------------------------------------------------------------

-- Everything the standings screen needs, in one call.
create function public.get_standings(division uuid)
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
    'format', d.format,
    'tiebreakers', d.tiebreakers,
    'can_edit', private.can_manage(d.organization_id),
    -- Finished, but between teams that are not in the same group.
    'excluded_matches', (select count(*) from public.matches m
      where m.division_id = d.id and m.status in ('finished', 'forfeit')
        and m.playoff_series_id is null and d.format = 'groups_playoffs'
        and not exists (select 1 from public.group_teams h
          join public.group_teams a on a.group_id = h.group_id and a.team_id = m.away_team_id
          where h.team_id = m.home_team_id)),
    'ungrouped_teams', (select count(*) from public.teams t
      where t.division_id = d.id and d.format = 'groups_playoffs'
        and not exists (select 1 from public.group_teams g where g.team_id = t.id)),
    'rows', (select coalesce(jsonb_agg(jsonb_build_object(
        'team_id', s.team_id, 'name', t.name, 'group_name', g.name, 'position', s.position,
        'played', s.played, 'wins', s.wins, 'losses', s.losses, 'forfeits', s.forfeits,
        'points_for', s.points_for, 'points_against', s.points_against,
        'table_points', s.table_points, 'tiebreaker', s.tiebreaker, 'tied', s.tied)
      -- Decided ties are numbered one by one, so the position already orders them.
      order by g.name, s.position, t.name), '[]')
      from public.standings s
      join public.teams t on t.id = s.team_id
      left join public.groups g on g.id = s.group_id
      where s.division_id = d.id));
end $$;

-- teams: the tied ones, in the order the organizer wants them.
create function public.set_tie_order(division uuid, teams uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions;
  block uuid[];
begin
  select * into d from public.divisions where id = division for update;
  if d.id is null or not private.can_manage(d.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select array_agg(s.team_id) into block from public.standings x
    join public.standings s on s.division_id = x.division_id and s.position = x.position
      and s.group_id is not distinct from x.group_id and s.tied
    where x.division_id = d.id and x.team_id = teams[1];
  if block is null or cardinality(teams) <> cardinality(block)
      or not (teams @> block and teams <@ block) then
    raise exception 'the tie changed';
  end if;
  insert into public.standing_decisions (organization_id, division_id, team_ids, snapshot)
    values (d.organization_id, d.id, teams, private.tie_snapshot(d.id, teams));
  insert into public.audit_log
    (organization_id, actor_id, table_name, row_id, action, new_data)
  values (d.organization_id, auth.uid(), 'standings', d.id, 'tie_order',
    jsonb_build_object('teams', teams));
  perform private.recompute_standings(d.id);
end $$;

-- Undoes the decision that includes this team.
create function public.clear_tie_order(division uuid, team uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions;
begin
  select * into d from public.divisions where id = division for update;
  if d.id is null or not private.can_manage(d.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  delete from public.standing_decisions s
    where s.division_id = d.id and team = any (s.team_ids);
  if not found then
    return; -- a repeated request
  end if;
  insert into public.audit_log
    (organization_id, actor_id, table_name, row_id, action, new_data)
  values (d.organization_id, auth.uid(), 'standings', d.id, 'tie_order_cleared',
    jsonb_build_object('team', team));
  perform private.recompute_standings(d.id);
end $$;

do $$
declare f text;
begin
  foreach f in array array['get_standings(uuid)', 'set_tie_order(uuid, uuid[])',
    'clear_tie_order(uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

-- Tables of the matches already played.
select private.recompute_standings(id) from public.divisions;
