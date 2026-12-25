-- Phase 5, part 1: brackets. The database decides who qualifies, how they are
-- seeded and who meets whom. Winners do not advance yet (part 2).

-- How the current bracket of a division was made.
create table public.playoff_brackets (
  division_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  method text not null check (method in ('standings', 'draw', 'manual')),
  -- Teams from seed 1 down.
  seeds uuid[] not null,
  size int not null check (size in (2, 4, 8, 16, 32)),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, division_id)
    references public.divisions (organization_id, id) on delete cascade
);

alter table public.playoff_brackets enable row level security;
revoke all on public.playoff_brackets from anon, authenticated;
grant select on public.playoff_brackets to authenticated;
create policy member_read on public.playoff_brackets for select to authenticated
  using (private.is_member(organization_id));
create trigger keep_organization before update on public.playoff_brackets
  for each row execute function private.keep_organization();

-- Which game of its series a playoff match is.
alter table public.matches add column series_game int check (series_game between 1 and 3);
create unique index on public.matches (playoff_series_id, series_game);

-- The playoff options are only written by generate_playoffs.
revoke update on public.divisions from authenticated;
grant update (category_id, branch, format, tiebreakers, abbreviate_player_names)
  on public.divisions to authenticated;

-- Protections ---------------------------------------------------------------------

-- A playoff match has no group and no round of the schedule.
create function private.check_playoff_match() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.playoff_series_id is not null then
    new.group_id := null;
    new.round := null;
  end if;
  return new;
end $$;
-- Named to run after matches_check, which fills in the group.
create trigger matches_playoff before insert or update on public.matches
  for each row execute function private.check_playoff_match();

-- Security invoker on purpose: backend functions may change the teams of a
-- playoff match, a signed-in user may not.
create function private.keep_playoff_teams() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and old.playoff_series_id is not null
      and (new.home_team_id, new.away_team_id)
        is distinct from (old.home_team_id, old.away_team_id) then
    raise exception 'the teams of a playoff match come from the bracket';
  end if;
  return new;
end $$;
create trigger matches_keep_playoff_teams before update on public.matches
  for each row execute function private.keep_playoff_teams();

drop policy organizer_delete on public.matches;
create policy organizer_delete on public.matches for delete to authenticated
  using (private.can_manage(organization_id) and status = 'scheduled'
    and playoff_series_id is null and not private.has_capture(id));

-- Redoing the schedule leaves the playoff matches alone.
create or replace function public.save_schedule(division uuid, items jsonb, replace_existing boolean)
returns int language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.lock_division(division);
  saved int;
begin
  if replace_existing then
    if exists (select 1 from public.matches m where m.division_id = division
        and m.playoff_series_id is null
        and (m.status <> 'scheduled' or private.has_capture(m.id))) then
      raise exception 'match already started';
    end if;
    delete from public.matches m where m.division_id = division and m.playoff_series_id is null;
  elsif exists (select 1 from public.matches m
      join jsonb_to_recordset(items) as i(home uuid, away uuid)
        on m.home_team_id = i.home and m.away_team_id = i.away
      where m.division_id = division and m.playoff_series_id is null) then
    -- Also stops the same schedule from being saved twice.
    raise exception 'schedule already saved';
  end if;

  insert into public.matches
    (organization_id, division_id, round, home_team_id, away_team_id, venue_id, scheduled_at)
  select org, division, i.round, i.home, i.away, i.venue,
    private.league_time(org, i.date, i."time")
  from jsonb_to_recordset(items)
    as i(round int, home uuid, away uuid, venue uuid, date date, "time" time);
  get diagnostics saved = row_count;
  return saved;
end $$;

-- Planning ------------------------------------------------------------------------

-- Seeds in bracket order: 8 gives {1,8,4,5,2,7,3,6}.
create function private.bracket_slots(size int) returns int[]
language plpgsql immutable set search_path = '' as $$
declare
  slots int[] := '{1}';
begin
  while cardinality(slots) < size loop
    slots := array(select case side when 1 then s else 2 * cardinality(slots) + 1 - s end
      from unnest(slots) with ordinality as u (s, n), generate_series(1, 2) as side
      order by n, side);
  end loop;
  return slots;
end $$;

-- Gives each high seed, best first, a low seed of another group, as close as
-- possible to the one it would normally meet. Null when there is no way.
create function private.pair_lows(highs int[], lows int[], wanted int[], groups text[])
returns int[] language plpgsql immutable set search_path = '' as $$
declare
  candidate int;
  rest int[];
begin
  if cardinality(highs) = 0 then
    return '{}';
  end if;
  for candidate in select l from unnest(lows) as l order by abs(l - wanted[1]), l loop
    continue when groups[candidate] = groups[highs[1]];
    rest := private.pair_lows(highs[2:], array_remove(lows, candidate), wanted[2:], groups);
    if rest is not null then
      return candidate || rest;
    end if;
  end loop;
  return null;
end $$;

-- What a bracket with these options would be, and what stops it.
-- options: {"qualifiers", "per_group", "allow_byes", "series_length", "third_place",
--   "method": "draw" | "manual", "order": [team uuid]}
create function private.plan_playoffs(d public.divisions, options jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  modality public.modality;
  method text;
  chosen uuid[] := array(select value::uuid
    from jsonb_array_elements_text(coalesce(options -> 'order', '[]')));
  team_count int;
  group_count int := 1;
  min_group int;
  per_group int;
  qualifiers int;
  size int := 2;
  seeds uuid[] := '{}';
  groups text[] := '{}';
  slots int[];
  highs int[] := '{}';
  lows int[] := '{}';
  paired int[];
  pairs jsonb := '[]';
  problems jsonb := '[]';
  warnings jsonb := '[]';
  item record;
  found_count int;
  crowded boolean;
  i int;
begin
  select c.modality into modality from public.competitions c where c.id = d.competition_id;
  select count(*) into team_count from public.teams t where t.division_id = d.id;
  min_group := team_count;

  if d.format = 'single_elimination' then
    method := coalesce(options ->> 'method', 'draw');
    if method not in ('draw', 'manual') then
      raise exception 'unknown method';
    end if;
    qualifiers := team_count;
  else
    method := 'standings';
    if d.format = 'groups_playoffs' then
      select count(*), coalesce(min(g.n), 0) into group_count, min_group from (
        select count(*)::int as n from public.group_teams h
        where h.division_id = d.id group by h.group_id) g;
      if group_count = 0 or exists (select 1 from public.teams t where t.division_id = d.id
          and not exists (select 1 from public.group_teams h where h.team_id = t.id)) then
        problems := problems || jsonb_build_object('code', 'ungrouped');
        group_count := greatest(group_count, 1);
      end if;
      -- By default, the most per group that gives 8 or fewer without byes.
      per_group := coalesce((options ->> 'per_group')::int,
        (select max(k) from generate_series(1, min_group) as k
          where k * group_count in (2, 4, 8)),
        least(2, min_group));
      qualifiers := per_group * group_count;
      if per_group < 1 or per_group > min_group then
        problems := problems || jsonb_build_object('code', 'invalid_size');
      end if;
    else
      -- By default, the largest power of two that fits, up to 8.
      qualifiers := coalesce((options ->> 'qualifiers')::int,
        case when team_count >= 8 then 8 when team_count >= 4 then 4 else 2 end);
      per_group := qualifiers;
    end if;
  end if;

  if team_count < 2 then
    problems := problems || jsonb_build_object('code', 'few_teams');
  end if;
  if coalesce(qualifiers, 0) < 2 or qualifiers > least(team_count, 32) then
    problems := problems || jsonb_build_object('code', 'invalid_size');
  end if;
  while size < least(coalesce(qualifiers, 2), 32) loop
    size := size * 2;
  end loop;
  if qualifiers between 2 and 32 and size > qualifiers
      and not coalesce((options ->> 'allow_byes')::boolean, false) then
    problems := problems || jsonb_build_object('code', 'needs_byes');
  end if;
  if coalesce((options ->> 'third_place')::boolean, false) and qualifiers < 4 then
    problems := problems || jsonb_build_object('code', 'third_place');
  end if;
  if coalesce((options ->> 'series_length')::int, 1) not in (1, 3) then
    raise exception 'a series is one game or three';
  end if;

  if method = 'manual' then
    if cardinality(chosen) = team_count and not exists (select 1 from public.teams t
        where t.division_id = d.id and t.id <> all (chosen)) then
      seeds := chosen;
    else
      problems := problems || jsonb_build_object('code', 'bad_order');
    end if;
  elsif method = 'standings' then
    select count(*) into found_count from public.matches m
      where m.division_id = d.id and m.playoff_series_id is null
        and m.status in ('scheduled', 'in_progress');
    if found_count > 0 then
      problems := problems || jsonb_build_object('code', 'pending', 'count', found_count);
    end if;

    -- A shared place that reaches into the qualifiers changes who goes or who meets.
    for item in
      select jsonb_agg(t.name order by t.name) as names
      from public.standings s join public.teams t on t.id = s.team_id
      where s.division_id = d.id and s.position <= per_group
      group by s.group_id, s.position having count(*) > 1
    loop
      problems := problems || jsonb_build_object('code', 'tie', 'teams', item.names);
    end loop;

    -- Same place in different groups: compared per game, groups may differ in size.
    for item in
      with ranked as (
        select s.team_id, t.name, s.position,
          round(s.wins::numeric / greatest(s.played, 1), 8) as k1,
          case when modality = '3x3' then 0
            else round(s.table_points::numeric / greatest(s.played, 1), 8) end as k2,
          round((s.points_for - s.points_against)::numeric / greatest(s.played, 1), 8) as k3,
          round(s.points_for::numeric / greatest(s.played, 1), 8) as k4
        from public.standings s join public.teams t on t.id = s.team_id
        where s.division_id = d.id and s.position <= per_group)
      select jsonb_agg(r.name order by r.name) as names,
        jsonb_agg(r.team_id order by r.name) as ids
      from ranked r
      -- A tie inside one group was reported above.
      where not exists (select 1 from public.standings x join public.standings y
        on y.division_id = x.division_id and y.position = x.position and y.team_id <> x.team_id
          and y.group_id is not distinct from x.group_id
        where x.division_id = d.id and x.team_id = r.team_id)
      group by r.position, r.k1, r.k2, r.k3, r.k4
      having count(*) > 1 and count(array_position(chosen, r.team_id)) < count(*)
    loop
      problems := problems
        || jsonb_build_object('code', 'cross_tie', 'teams', item.names, 'ids', item.ids);
    end loop;

    seeds := array(
      select s.team_id
      from public.standings s join public.teams t on t.id = s.team_id
      where s.division_id = d.id and s.position <= per_group
      order by s.position,
        round(s.wins::numeric / greatest(s.played, 1), 8) desc,
        case when modality = '3x3' then 0
          else round(s.table_points::numeric / greatest(s.played, 1), 8) end desc,
        round((s.points_for - s.points_against)::numeric / greatest(s.played, 1), 8) desc,
        round(s.points_for::numeric / greatest(s.played, 1), 8) desc,
        array_position(chosen, s.team_id), t.name);

    -- Pairs of the same group that never met: the schedule may be incomplete.
    select count(*) into found_count
      from public.teams a join public.teams b on b.division_id = a.division_id and a.id < b.id
      where a.division_id = d.id
        and (d.format = 'round_robin' or exists (select 1 from public.group_teams x
          join public.group_teams y on y.group_id = x.group_id and y.team_id = b.id
          where x.team_id = a.id))
        and not exists (select 1 from public.matches m where m.division_id = d.id
          and m.playoff_series_id is null and m.home_team_id in (a.id, b.id)
          and m.away_team_id in (a.id, b.id));
    if found_count > 0 then
      warnings := warnings || jsonb_build_object('code', 'missing', 'count', found_count);
    end if;
    select count(distinct e.match_id) into found_count
      from public.match_events e join public.matches m on m.id = e.match_id
      where m.division_id = d.id and e.state = 'held';
    if found_count > 0 then
      warnings := warnings || jsonb_build_object('code', 'held', 'count', found_count);
    end if;
  end if;

  -- Who meets whom in the first round.
  if cardinality(seeds) between 2 and 32 and cardinality(seeds) = qualifiers then
    groups := array(select coalesce(h.group_id::text, '')
      from unnest(seeds) with ordinality as u (team, n)
      left join public.group_teams h on h.team_id = u.team and d.format = 'groups_playoffs'
      order by n);
    slots := private.bracket_slots(size);
    for i in 1..size / 2 loop
      if slots[2 * i] <= qualifiers then
        highs := highs || slots[2 * i - 1];
        lows := lows || slots[2 * i];
      end if;
    end loop;
    -- Best seed first, each with the rival it would normally have.
    lows := array(select l from unnest(highs, lows) as p (h, l) order by h);
    highs := array(select h from unnest(highs) as h order by h);
    if d.format = 'groups_playoffs' and group_count > 1 then
      -- There is a way unless one group fills more places than there are matches.
      select exists (select 1 from unnest(highs || lows) as s (seed)
        group by groups[s.seed] having count(*) > cardinality(highs)) into crowded;
      if not crowded then
        paired := private.pair_lows(highs, lows, lows, groups);
      end if;
      if paired is null then
        warnings := warnings || jsonb_build_object('code', 'same_group');
      end if;
    end if;
    paired := coalesce(paired, lows);
    for i in 1..size / 2 loop
      pairs := pairs || jsonb_build_object('position', i, 'home_seed', slots[2 * i - 1],
        'away_seed', paired[array_position(highs, slots[2 * i - 1])]);
    end loop;
  end if;

  return jsonb_build_object('method', method, 'qualifiers', qualifiers,
    'per_group', case when d.format = 'groups_playoffs' then per_group end,
    'size', size, 'byes', greatest(size - qualifiers, 0),
    'problems', problems, 'warnings', warnings, 'pairs', pairs,
    'seeds', (select coalesce(jsonb_agg(jsonb_build_object('seed', u.n, 'team_id', t.id,
          'name', t.name, 'group_name', g.name) order by u.n), '[]')
      from unnest(seeds) with ordinality as u (team, n)
      join public.teams t on t.id = u.team
      left join public.group_teams h on h.team_id = t.id and d.format = 'groups_playoffs'
      left join public.groups g on g.id = h.group_id));
end $$;

-- The division, locked, for whoever can manage its league.
create function private.managed_division(division uuid) returns public.divisions
language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions;
begin
  select * into d from public.divisions where id = division for update;
  if d.id is null or not private.can_manage(d.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return d;
end $$;

create function public.preview_playoffs(division uuid, options jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  return private.plan_playoffs(private.managed_division(division), options);
end $$;

-- confirm_missing: generate even though some teams never met.
create function public.generate_playoffs(
  division uuid, options jsonb, confirm_missing boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions := private.managed_division(division);
  plan jsonb;
  method text;
  seeds uuid[];
  size int;
  rounds int := 0;
  games int := coalesce((options ->> 'series_length')::int, 1);
  third boolean := coalesce((options ->> 'third_place')::boolean, false);
  r int;
  p int;
  pair jsonb;
  s record;
begin
  if exists (select 1 from public.playoff_brackets b where b.division_id = d.id) then
    raise exception 'the bracket already exists';
  end if;
  -- The draw happens here, so whoever asks cannot choose its result.
  if d.format = 'single_elimination' and coalesce(options ->> 'method', 'draw') = 'draw' then
    options := options || jsonb_build_object('method', 'manual', 'order',
      (select jsonb_agg(t.id order by gen_random_uuid()) from public.teams t
        where t.division_id = d.id));
    method := 'draw';
  end if;

  plan := private.plan_playoffs(d, options);
  if jsonb_array_length(plan -> 'problems') > 0 then
    raise exception 'playoffs blocked: %', plan -> 'problems' -> 0 ->> 'code';
  end if;
  if not confirm_missing and plan -> 'warnings' @> '[{"code":"missing"}]' then
    raise exception 'playoffs blocked: missing';
  end if;
  method := coalesce(method, plan ->> 'method');
  size := (plan ->> 'size')::int;
  seeds := array(select (value ->> 'team_id')::uuid
    from jsonb_array_elements(plan -> 'seeds') order by (value ->> 'seed')::int);
  while power(2, rounds) < size loop
    rounds := rounds + 1;
  end loop;

  update public.divisions set
      playoff_qualifiers = (plan ->> 'qualifiers')::int,
      qualifiers_per_group = (plan ->> 'per_group')::int,
      playoff_allow_byes = (plan ->> 'byes')::int > 0,
      series_length = games, third_place_match = third
    where id = d.id;
  delete from public.playoff_series x where x.division_id = d.id;
  insert into public.playoff_brackets (division_id, organization_id, method, seeds, size)
    values (d.id, d.organization_id, method, seeds, size);

  -- From the final down, so each series can point to the next one.
  for r in reverse rounds..2 loop
    for p in 1..size / (2 ^ r)::int loop
      insert into public.playoff_series
          (organization_id, division_id, round, position, next_series_id)
        values (d.organization_id, d.id, r, p,
          (select id from public.playoff_series x where x.division_id = d.id
            and x.round = r + 1 and x.position = (p + 1) / 2 and not x.is_third_place));
    end loop;
  end loop;
  if third then
    insert into public.playoff_series
        (organization_id, division_id, round, position, is_third_place)
      values (d.organization_id, d.id, rounds, 1, true);
  end if;

  for pair in select value from jsonb_array_elements(plan -> 'pairs') loop
    p := (pair ->> 'position')::int;
    if pair ->> 'away_seed' is not null then
      insert into public.playoff_series (organization_id, division_id, round, position,
          home_seed, away_seed, home_team_id, away_team_id, next_series_id)
        values (d.organization_id, d.id, 1, p,
          (pair ->> 'home_seed')::int, (pair ->> 'away_seed')::int,
          seeds[(pair ->> 'home_seed')::int], seeds[(pair ->> 'away_seed')::int],
          (select id from public.playoff_series x where x.division_id = d.id
            and x.round = 2 and x.position = (p + 1) / 2 and not x.is_third_place));
    else
      -- A bye: the team waits in the second round.
      update public.playoff_series x set
          home_seed = case when p % 2 = 1 then (pair ->> 'home_seed')::int else x.home_seed end,
          home_team_id = case when p % 2 = 1
            then seeds[(pair ->> 'home_seed')::int] else x.home_team_id end,
          away_seed = case when p % 2 = 0 then (pair ->> 'home_seed')::int else x.away_seed end,
          away_team_id = case when p % 2 = 0
            then seeds[(pair ->> 'home_seed')::int] else x.away_team_id end
        where x.division_id = d.id and x.round = 2 and x.position = (p + 1) / 2
          and not x.is_third_place;
    end if;
  end loop;

  -- The games that are certain to be played. The better seed hosts the first one.
  for s in select x.id, x.home_team_id, x.away_team_id, x.home_seed, x.away_seed
      from public.playoff_series x
      where x.division_id = d.id and x.home_team_id is not null and x.away_team_id is not null
      order by x.round, x.position loop
    insert into public.matches (organization_id, division_id, playoff_series_id, series_game,
        home_team_id, away_team_id)
      select d.organization_id, d.id, s.id, g,
        case when (g = 2) = (s.home_seed < s.away_seed) then s.away_team_id else s.home_team_id end,
        case when (g = 2) = (s.home_seed < s.away_seed) then s.home_team_id else s.away_team_id end
      from generate_series(1, case games when 3 then 2 else 1 end) as g;
  end loop;

  insert into public.audit_log
    (organization_id, actor_id, table_name, row_id, action, new_data)
  values (d.organization_id, auth.uid(), 'playoffs', d.id, 'generated',
    jsonb_build_object('method', method, 'seeds', seeds, 'qualifiers', plan -> 'qualifiers',
      'byes', plan -> 'byes', 'series_length', games, 'third_place', third));
end $$;

-- Someone opened the sheet, captured or closed a playoff match.
create function private.playoffs_started(division uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.matches m
    where m.division_id = division and m.playoff_series_id is not null
      and (m.status <> 'scheduled' or private.has_capture(m.id)
        or exists (select 1 from public.match_captures c where c.match_id = m.id)))
$$;

create function public.delete_playoffs(division uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.divisions := private.managed_division(division);
begin
  if private.playoffs_started(d.id) then
    raise exception 'the playoffs already started';
  end if;
  delete from public.matches m where m.division_id = d.id and m.playoff_series_id is not null;
  delete from public.playoff_series x where x.division_id = d.id;
  delete from public.playoff_brackets b where b.division_id = d.id;
  if found then
    insert into public.audit_log (organization_id, actor_id, table_name, row_id, action)
      values (d.organization_id, auth.uid(), 'playoffs', d.id, 'deleted');
  end if;
end $$;

-- App ----------------------------------------------------------------------------

-- Everything the bracket screen needs, in one call.
create function public.get_playoffs(division uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  d public.divisions;
  b public.playoff_brackets;
begin
  select * into d from public.divisions where id = division;
  if d.id is null or not private.is_member(d.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  select * into b from public.playoff_brackets x where x.division_id = d.id;
  return jsonb_build_object(
    'format', d.format,
    'can_edit', private.can_manage(d.organization_id),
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
      'series_length', d.series_length,
      'seeds', (select coalesce(jsonb_agg(jsonb_build_object('seed', u.n, 'team_id', t.id,
          'name', t.name) order by u.n), '[]')
        from unnest(b.seeds) with ordinality as u (team, n)
        join public.teams t on t.id = u.team),
      'series', (select coalesce(jsonb_agg(jsonb_build_object(
          'id', s.id, 'round', s.round, 'position', s.position,
          'is_third_place', s.is_third_place,
          'home_seed', s.home_seed, 'home_name', h.name,
          'away_seed', s.away_seed, 'away_name', a.name,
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

-- The match list also says which stage of the playoffs a match belongs to.
drop function public.match_list(uuid, uuid, uuid);
create function public.match_list(
  org uuid default null, division uuid default null, match uuid default null)
returns table (
  match_id uuid, organization_id uuid, division_id uuid, league_name text,
  competition_name text, modality public.modality, category_name text, branch public.branch,
  round int, group_name text, home_team_id uuid, home_name text, away_team_id uuid,
  away_name text, venue_id uuid, venue_name text, local_date text, local_time text,
  scorer_user_id uuid, scorer_name text, status public.match_status,
  home_score int, away_score int, forfeit_home boolean, forfeit_away boolean,
  series_id uuid, series_round int, series_rounds int, third_place boolean, series_game int)
language sql stable security definer set search_path = '' as $$
  select m.id, m.organization_id, m.division_id, o.name, c.name, c.modality, cat.name,
    d.branch, m.round, g.name, h.id, h.name, a.id, a.name, v.id, v.name,
    to_char(m.scheduled_at at time zone o.timezone, 'YYYY-MM-DD'),
    to_char(m.scheduled_at at time zone o.timezone, 'HH24:MI'),
    m.scorer_user_id,
    case when me.role = 'organizer' or m.scorer_user_id = me.user_id then p.display_name end,
    m.status, m.home_score, m.away_score, m.forfeit_home, m.forfeit_away,
    s.id, s.round,
    (select max(x.round) from public.playoff_series x where x.division_id = m.division_id),
    s.is_third_place, m.series_game
  from public.matches m
  join public.memberships me on me.organization_id = m.organization_id
    and me.user_id = auth.uid() and me.status = 'active'
  join public.organizations o on o.id = m.organization_id
  join public.divisions d on d.id = m.division_id
  join public.competitions c on c.id = d.competition_id
  join public.categories cat on cat.id = d.category_id
  join public.teams h on h.id = m.home_team_id
  join public.teams a on a.id = m.away_team_id
  left join public.groups g on g.id = m.group_id
  left join public.venues v on v.id = m.venue_id
  left join public.profiles p on p.id = m.scorer_user_id
  left join public.playoff_series s on s.id = m.playoff_series_id
  where (match_list.org is null or m.organization_id = match_list.org)
    and (match_list.division is null or m.division_id = match_list.division)
    and (match_list.match is null or m.id = match_list.match)
    and (coalesce(match_list.org, match_list.division, match_list.match) is not null
      or me.role = 'organizer' or m.scorer_user_id = me.user_id)
  order by m.scheduled_at nulls last, m.round, s.round, s.position, m.series_game, h.name
$$;

revoke all on function private.check_playoff_match(), private.keep_playoff_teams(),
  private.bracket_slots(int), private.pair_lows(int[], int[], int[], text[]),
  private.plan_playoffs(public.divisions, jsonb), private.managed_division(uuid),
  private.playoffs_started(uuid)
  from public;

do $$
declare f text;
begin
  foreach f in array array['preview_playoffs(uuid, jsonb)',
    'generate_playoffs(uuid, jsonb, boolean)', 'delete_playoffs(uuid)', 'get_playoffs(uuid)',
    'match_list(uuid, uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
