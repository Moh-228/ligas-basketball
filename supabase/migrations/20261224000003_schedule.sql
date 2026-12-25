-- Phase 3, part 1: schedule, matches and no-shows.

alter table public.matches add column round int check (round > 0);
create index on public.matches (division_id, round);

-- Status and score are only written by backend functions, so the organizer can
-- plan a match but cannot type a result into it.
revoke insert, update on public.matches from authenticated;
grant insert (organization_id, division_id, group_id, home_team_id, away_team_id, venue_id,
  scheduled_at, scorer_user_id, round) on public.matches to authenticated;
grant update (group_id, home_team_id, away_team_id, venue_id, scheduled_at, scorer_user_id, round)
  on public.matches to authenticated;

create function private.has_capture(match uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.match_events where match_id = match)
    or exists (select 1 from public.match_player_stats where match_id = match)
    or exists (select 1 from public.sheet_reads where match_id = match)
$$;
revoke all on function private.has_capture(uuid) from public;
grant execute on function private.has_capture(uuid) to authenticated;

-- Only an untouched match can be deleted. Deleting a whole league still cascades.
drop policy organizer_delete on public.matches;
create policy organizer_delete on public.matches for delete to authenticated
  using (private.can_manage(organization_id) and status = 'scheduled'
    and not private.has_capture(id));

create function private.check_match() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  teams_changed boolean := tg_op = 'INSERT'
    or (new.home_team_id, new.away_team_id) is distinct from (old.home_team_id, old.away_team_id);
begin
  if tg_op = 'UPDATE' and teams_changed
    and (old.status <> 'scheduled' or private.has_capture(old.id)) then
    raise exception 'match already started';
  end if;
  -- The group follows from the teams.
  if teams_changed then
    new.group_id := (select h.group_id from public.group_teams h
      join public.group_teams a on a.group_id = h.group_id and a.team_id = new.away_team_id
      where h.team_id = new.home_team_id);
  end if;
  if new.scorer_user_id is not null
    and (tg_op = 'INSERT' or new.scorer_user_id is distinct from old.scorer_user_id)
    and not exists (select 1 from public.memberships where organization_id = new.organization_id
      and user_id = new.scorer_user_id and status = 'active') then
    raise exception 'the scorer has no access to the league';
  end if;
  return new;
end $$;

create trigger matches_check before insert or update on public.matches
  for each row execute function private.check_match();

-- Date and time are typed in the league's time zone.
create function private.league_time(org uuid, day date, hour time) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select (day + coalesce(hour, time '00:00')) at time zone timezone
  from public.organizations where id = org and day is not null
$$;
revoke all on function private.league_time(uuid, date, time) from public;
grant execute on function private.league_time(uuid, date, time) to authenticated;

-- Locks the division while its schedule changes. Row level security makes the
-- lock find nothing for anyone who cannot manage the league.
create function private.lock_division(division uuid) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  org uuid;
begin
  select organization_id into org from public.divisions where id = division for update;
  if org is null then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return org;
end $$;
revoke all on function private.lock_division(uuid) from public;
grant execute on function private.lock_division(uuid) to authenticated;

-- Saves a whole generated schedule, or nothing.
-- items: [{"round":1,"home":uuid,"away":uuid,"venue":uuid|null,"date":"2027-01-09","time":"18:00"}]
create function public.save_schedule(division uuid, items jsonb, replace_existing boolean)
returns int language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.lock_division(division);
  saved int;
begin
  if replace_existing then
    if exists (select 1 from public.matches m where m.division_id = division
        and (m.status <> 'scheduled' or private.has_capture(m.id))) then
      raise exception 'match already started';
    end if;
    delete from public.matches m where m.division_id = division;
  elsif exists (select 1 from public.matches m
      join jsonb_to_recordset(items) as i(home uuid, away uuid)
        on m.home_team_id = i.home and m.away_team_id = i.away
      where m.division_id = division) then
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

-- Creates (match = null) or edits one match.
create function public.save_match(
  division uuid, match uuid, round int, home uuid, away uuid, venue uuid,
  day date, hour time, scorer uuid)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.lock_division(division);
  saved uuid;
begin
  if match is null then
    insert into public.matches (organization_id, division_id, round, home_team_id, away_team_id,
        venue_id, scheduled_at, scorer_user_id)
      values (org, division, round, home, away, venue,
        private.league_time(org, day, hour), scorer)
      returning id into saved;
  else
    update public.matches m set round = save_match.round, home_team_id = home,
        away_team_id = away, venue_id = venue,
        scheduled_at = private.league_time(org, day, hour), scorer_user_id = scorer
      where m.id = match and m.division_id = division
      returning m.id into saved;
    if saved is null then
      raise exception 'match not found';
    end if;
  end if;
  return saved;
end $$;

-- Postpones the pending matches of a round. new_day is for the earliest one; the
-- others keep their distance in days, and every match keeps its time.
create function public.move_round(division uuid, round_number int, new_day date)
returns int language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.lock_division(division);
  moved int;
  first_day date;
begin
  select min((m.scheduled_at at time zone o.timezone)::date) into first_day
    from public.matches m join public.organizations o on o.id = m.organization_id
    where m.division_id = division and m.round = round_number and m.status = 'scheduled';
  update public.matches m
    set scheduled_at = private.league_time(org,
      new_day + coalesce((m.scheduled_at at time zone o.timezone)::date - first_day, 0),
      (m.scheduled_at at time zone o.timezone)::time)
    from public.organizations o
    where o.id = m.organization_id and m.division_id = division
      and m.round = round_number and m.status = 'scheduled';
  get diagnostics moved = row_count;
  return moved;
end $$;

-- Replaces the groups of a division. groups: [[team uuid, ...], ...]
create function public.save_groups(division uuid, team_groups jsonb)
returns void language plpgsql security invoker set search_path = '' as $$
declare
  org uuid := private.lock_division(division);
  item record;
  grp uuid;
begin
  if exists (select 1 from public.matches m where m.division_id = division) then
    raise exception 'delete the schedule before changing groups';
  end if;
  delete from public.groups g where g.division_id = division;
  for item in select value, ordinality as n
      from jsonb_array_elements(team_groups) with ordinality loop
    insert into public.groups (organization_id, division_id, name)
      values (org, division, chr(64 + item.n::int)) returning id into grp;
    insert into public.group_teams (organization_id, division_id, group_id, team_id)
      select org, division, grp, t::uuid from jsonb_array_elements_text(item.value) as t;
  end loop;
end $$;

-- No-show: the organizer or the assigned scorer. The score comes from the rules.
create function public.forfeit_match(match uuid, home_absent boolean, away_absent boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  score jsonb;
begin
  select * into m from public.matches where id = match for update;
  if not (home_absent or away_absent) then
    raise exception 'choose the team that did not show up';
  end if;
  -- Sending the same request twice changes nothing.
  if m.status = 'forfeit' and m.forfeit_home = home_absent and m.forfeit_away = away_absent then
    -- The assigned scorer can no longer write here, but may be retrying.
    if private.is_organizer(m.organization_id) or (private.is_member(m.organization_id)
        and m.scorer_user_id = auth.uid()) then
      return;
    end if;
  end if;
  if m.id is null or not private.can_capture(m.organization_id, m.id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if m.status <> 'scheduled' or private.has_capture(m.id) then
    raise exception 'match already started';
  end if;
  select c.rules -> 'forfeit_score' into score from public.divisions d
    join public.competitions c on c.id = d.competition_id where d.id = m.division_id;
  update public.matches set status = 'forfeit', forfeit_home = home_absent,
      forfeit_away = away_absent,
      home_score = case when home_absent and away_absent then 0
        when home_absent then (score ->> 1)::int else (score ->> 0)::int end,
      away_score = case when home_absent and away_absent then 0
        when away_absent then (score ->> 1)::int else (score ->> 0)::int end
    where id = m.id;
end $$;

-- Undoes a no-show marked by mistake. Organizer only.
create function public.cancel_forfeit(match uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.matches set status = 'scheduled', forfeit_home = false, forfeit_away = false,
      home_score = null, away_score = null
    where id = match and status = 'forfeit' and private.can_manage(organization_id);
  if not found then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
end $$;

-- Matches with their names, dated in the league's time zone. With no filter:
-- everything the caller runs (organizer) or is assigned to (scorer).
create function public.match_list(
  org uuid default null, division uuid default null, match uuid default null)
returns table (
  match_id uuid, organization_id uuid, division_id uuid, league_name text,
  competition_name text, modality public.modality, category_name text, branch public.branch,
  round int, group_name text, home_team_id uuid, home_name text, away_team_id uuid,
  away_name text, venue_id uuid, venue_name text, local_date text, local_time text,
  scorer_user_id uuid, scorer_name text, status public.match_status,
  home_score int, away_score int, forfeit_home boolean, forfeit_away boolean)
language sql stable security definer set search_path = '' as $$
  select m.id, m.organization_id, m.division_id, o.name, c.name, c.modality, cat.name,
    d.branch, m.round, g.name, h.id, h.name, a.id, a.name, v.id, v.name,
    to_char(m.scheduled_at at time zone o.timezone, 'YYYY-MM-DD'),
    to_char(m.scheduled_at at time zone o.timezone, 'HH24:MI'),
    m.scorer_user_id,
    case when me.role = 'organizer' or m.scorer_user_id = me.user_id then p.display_name end,
    m.status, m.home_score, m.away_score, m.forfeit_home, m.forfeit_away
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
  where (match_list.org is null or m.organization_id = match_list.org)
    and (match_list.division is null or m.division_id = match_list.division)
    and (match_list.match is null or m.id = match_list.match)
    and (coalesce(match_list.org, match_list.division, match_list.match) is not null
      or me.role = 'organizer' or m.scorer_user_id = me.user_id)
  order by m.scheduled_at nulls last, m.round, h.name
$$;

do $$
declare f text;
begin
  foreach f in array array['save_schedule(uuid, jsonb, boolean)',
    'save_match(uuid, uuid, int, uuid, uuid, uuid, date, time, uuid)',
    'move_round(uuid, int, date)', 'save_groups(uuid, jsonb)',
    'forfeit_match(uuid, boolean, boolean)', 'cancel_forfeit(uuid)',
    'match_list(uuid, uuid, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function private.check_match() from public;
