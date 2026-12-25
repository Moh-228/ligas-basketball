-- Phase 3, part 2: digital scoresheet. Captures are only written by these
-- functions, and score and stats are always derived from the events.

alter table public.matches
  -- Copy of the competition rules, so a later change does not alter a game.
  add column rules jsonb check (jsonb_typeof(rules) = 'object'),
  -- Grows with every change to a closed result.
  add column revision int not null default 0;

alter table public.match_events
  add column device_id uuid,
  add column device_seq int,
  add column state text not null default 'applied' check (state in ('applied', 'held', 'discarded')),
  add column server_seq bigint generated always as identity;

-- A basket can only be undone once.
create unique index on public.match_events (voided_event_id) where state = 'applied';

-- Which user and phone is capturing each match.
create table public.match_captures (
  match_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  device_id uuid not null,
  claimed_at timestamptz not null default now(),
  last_sync_at timestamptz,
  foreign key (organization_id, match_id)
    references public.matches (organization_id, id) on delete cascade
);

-- Who plays in each match, to count games played.
create table public.match_attendance (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  match_id uuid not null,
  team_id uuid not null,
  player_id uuid not null,
  primary key (match_id, player_id),
  foreign key (organization_id, match_id)
    references public.matches (organization_id, id) on delete cascade,
  foreign key (organization_id, team_id, player_id)
    references public.roster_entries (organization_id, team_id, player_id) on delete cascade
);

do $$
declare t text;
begin
  foreach t in array array['match_captures', 'match_attendance'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy member_read on public.%I for select to authenticated
      using (private.is_member(organization_id))', t);
    execute format('create trigger keep_organization before update on public.%I
      for each row execute function private.keep_organization()', t);
  end loop;
end $$;

revoke insert on public.match_events from authenticated;
drop policy capture_insert on public.match_events;
revoke insert, update, delete on public.match_player_stats from authenticated;
drop policy capture_insert on public.match_player_stats;
drop policy capture_update on public.match_player_stats;
drop policy organizer_delete on public.match_player_stats;

-- 3x3: first to two points wins the overtime; warnings at 7 and 10 team fouls.
create or replace function private.default_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rules := case new.modality
    when '5x5' then '{"periods":4,"period_minutes":10,"overtime":true,"personal_foul_limit":5,
      "win_points":2,"loss_points":1,"forfeit_points":0,"forfeit_score":[20,0]}'::jsonb
    else '{"periods":1,"period_minutes":10,"target_score":21,"team_foul_control":true,
      "overtime":true,"overtime_target":2,"team_foul_warnings":[7,10],
      "forfeit_score":[21,0]}'::jsonb
  end || new.rules;
  return new;
end $$;

update public.competitions
  set rules = '{"overtime":true,"overtime_target":2,"team_foul_warnings":[7,10]}'::jsonb || rules
  where modality = '3x3';

-- Helpers ------------------------------------------------------------------------

-- Applied baskets and fouls that nobody undid.
create function private.active_events(match uuid) returns setof public.match_events
language sql stable security definer set search_path = '' as $$
  select e.* from public.match_events e
  where e.match_id = match and e.state = 'applied' and e.kind <> 'void'
    and not exists (select 1 from public.match_events v
      where v.voided_event_id = e.id and v.state = 'applied')
$$;

-- Organizer: any match. Scorer: only an assigned one. Status is checked by each caller.
create function private.may_score(m public.matches) returns boolean
language sql stable security definer set search_path = '' as $$
  -- coalesce: an unassigned match has a null scorer, and null would slip past "if not".
  select coalesce(private.org_is_writable(m.organization_id) and (
    private.is_organizer(m.organization_id)
    or (private.is_member(m.organization_id) and m.scorer_user_id = auth.uid())), false)
$$;

create function private.match_rules(m public.matches) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(m.rules, (select c.rules from public.divisions d
    join public.competitions c on c.id = d.competition_id where d.id = m.division_id))
$$;

create function private.refresh_score(match uuid) returns void
language sql security definer set search_path = '' as $$
  update public.matches m set
    home_score = (select coalesce(sum(points), 0) from private.active_events(m.id)
      where team_id = m.home_team_id),
    away_score = (select coalesce(sum(points), 0) from private.active_events(m.id)
      where team_id = m.away_team_id)
  where m.id = match
$$;

-- One row per player who attended or appears in the events. Baskets without a
-- player only count for the team score.
create function private.compute_stats(match uuid) returns void
language sql security definer set search_path = '' as $$
  delete from public.match_player_stats where match_id = match;
  insert into public.match_player_stats
    (organization_id, match_id, team_id, player_id, made_1, made_2, made_3, fouls)
  select m.organization_id, m.id, p.team_id, p.player_id,
    count(e.id) filter (where e.points = 1),
    count(e.id) filter (where e.points = 2),
    count(e.id) filter (where e.points = 3),
    count(e.id) filter (where e.kind = 'foul')
  from public.matches m
  join (
    select team_id, player_id from public.match_attendance where match_id = match
    union
    select team_id, player_id from private.active_events(match) where player_id is not null
  ) p on true
  left join private.active_events(match) e on e.player_id = p.player_id
  where m.id = match
  group by m.organization_id, m.id, p.team_id, p.player_id;
$$;

create function private.insert_event(
  m public.matches, item jsonb, device uuid, event_state text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target uuid := (item ->> 'voided_event_id')::uuid;
  new_state text := event_state;
begin
  if (item ->> 'points')::int = 3 and exists (select 1 from public.divisions d
      join public.competitions c on c.id = d.competition_id
      where d.id = m.division_id and c.modality = '3x3') then
    raise exception '3x3 has no 3-point baskets';
  end if;
  -- Undoing twice (two taps, or two phones) is the same as once. The second one is
  -- still stored, so the phone's captures are all accounted for.
  if target is not null and event_state = 'applied' and exists (select 1 from public.match_events
      where voided_event_id = target and state = 'applied') then
    new_state := 'discarded';
  end if;
  insert into public.match_events (id, organization_id, match_id, kind, team_id, player_id,
      points, period, voided_event_id, device_id, device_seq, state, created_by,
      device_created_at)
    values ((item ->> 'id')::uuid, m.organization_id, m.id,
      (item ->> 'kind')::public.event_kind, (item ->> 'team_id')::uuid,
      (item ->> 'player_id')::uuid, (item ->> 'points')::smallint, (item ->> 'period')::smallint,
      target, device, (item ->> 'seq')::int, new_state, auth.uid(),
      coalesce((item ->> 'created_at')::timestamptz, now()));
end $$;

-- Takes the lock if the match is free. Returns who holds it when it is not.
create function private.claim(m public.matches, device uuid) returns public.match_captures
language plpgsql security definer set search_path = '' as $$
declare
  c public.match_captures;
begin
  insert into public.match_captures (match_id, organization_id, user_id, device_id)
    values (m.id, m.organization_id, auth.uid(), device)
    on conflict (match_id) do nothing;
  select * into c from public.match_captures where match_id = m.id;
  return c;
end $$;

revoke all on function private.active_events(uuid), private.may_score(public.matches),
  private.match_rules(public.matches), private.refresh_score(uuid), private.compute_stats(uuid),
  private.insert_event(public.matches, jsonb, uuid, text), private.claim(public.matches, uuid)
  from public;

-- Sheet --------------------------------------------------------------------------

-- Reserves the match for this phone. Taking over is for the organizer, or for the
-- same person moving to another phone.
create function public.open_sheet(match uuid, device uuid, take_over boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  c public.match_captures;
  mine boolean;
  allowed boolean;
begin
  select * into m from public.matches where id = match for update;
  if m.id is null or not private.may_score(m) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if m.status not in ('scheduled', 'in_progress') then
    raise exception 'match is closed';
  end if;
  c := private.claim(m, device);
  mine := c.user_id = auth.uid() and c.device_id = device;
  allowed := c.user_id = auth.uid() or private.is_organizer(m.organization_id);
  if not mine and take_over and allowed then
    update public.match_captures set user_id = auth.uid(), device_id = device, claimed_at = now()
      where match_captures.match_id = m.id;
    mine := true;
  end if;
  return jsonb_build_object('mine', mine, 'can_take_over', allowed,
    'holder', (select display_name from public.profiles where id = c.user_id),
    'last_sync_at', c.last_sync_at);
end $$;

-- Everything the sheet needs, in one call.
create function public.get_sheet(match uuid)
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
          where e.match_id = m.id and e.player_id = p.id))),
    'attendance', (select coalesce(jsonb_agg(player_id), '[]')
      from public.match_attendance a where a.match_id = m.id),
    'events', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'kind', kind,
        'team_id', team_id, 'player_id', player_id, 'points', points, 'period', period,
        'voided_event_id', voided_event_id) order by server_seq), '[]')
      from public.match_events e where e.match_id = m.id and e.state = 'applied'));
end $$;

create function public.save_attendance(match uuid, device uuid, players uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  c public.match_captures;
begin
  select * into m from public.matches where id = match for update;
  if m.id is null or not private.may_score(m) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if m.status not in ('scheduled', 'in_progress') then
    raise exception 'match is closed';
  end if;
  c := private.claim(m, device);
  if c.user_id <> auth.uid() or c.device_id <> device then
    raise exception 'another phone is capturing';
  end if;
  delete from public.match_attendance a where a.match_id = m.id;
  insert into public.match_attendance (organization_id, match_id, team_id, player_id)
    select m.organization_id, m.id, r.team_id, r.player_id from public.roster_entries r
    where r.organization_id = m.organization_id
      and r.team_id in (m.home_team_id, m.away_team_id) and r.player_id = any (players);
  update public.matches set rules = private.match_rules(m) where id = m.id;
end $$;

-- Safe to repeat: an event is identified by the id its phone gave it. Events from
-- a phone that no longer holds the match are kept aside and do not count.
create function public.sync_events(match uuid, device uuid, items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  c public.match_captures;
  item jsonb;
  known public.match_events;
  event_state text;
  applied uuid[] := '{}';
  held uuid[] := '{}';
  rejected jsonb := '[]';
  changed boolean := false;
begin
  select * into m from public.matches where id = match for update;
  if m.id is null or not private.may_score(m) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  c := private.claim(m, device);
  event_state := case when c.user_id = auth.uid() and c.device_id = device
      and m.status in ('scheduled', 'in_progress') then 'applied' else 'held' end;

  for item in select value from jsonb_array_elements(items) loop
    begin
      select * into known from public.match_events where id = (item ->> 'id')::uuid;
      if known.id is not null then
        if known.match_id <> m.id then
          raise exception 'event id already used';
        end if;
        if known.state = 'held' then held := held || known.id;
        else applied := applied || known.id;
        end if;
      else
        perform private.insert_event(m, item, device, event_state);
        if event_state = 'applied' then
          applied := applied || (item ->> 'id')::uuid;
          changed := true;
        else
          held := held || (item ->> 'id')::uuid;
        end if;
      end if;
    exception when others then
      -- One bad event must not block the ones behind it.
      rejected := rejected || jsonb_build_object('id', item ->> 'id', 'message', sqlerrm);
    end;
  end loop;

  if changed then
    update public.matches set status = 'in_progress', capture_method = 'digital',
      rules = private.match_rules(m) where id = m.id;
    perform private.refresh_score(m.id);
  end if;
  if event_state = 'applied' then
    update public.match_captures set last_sync_at = now() where match_captures.match_id = m.id;
  end if;
  return jsonb_build_object('applied', to_jsonb(applied), 'held', to_jsonb(held),
    'rejected', rejected);
end $$;

-- expected: the events the phone has, so a match never closes with some missing.
create function public.finish_match(match uuid, device uuid, expected uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  c public.match_captures;
  result public.matches;
begin
  select * into m from public.matches where id = match for update;
  if m.id is null or not private.may_score(m) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if m.status = 'finished' then
    return; -- a repeated request
  end if;
  if m.status = 'forfeit' then
    raise exception 'match is closed';
  end if;
  c := private.claim(m, device);
  if c.user_id <> auth.uid() or c.device_id <> device then
    raise exception 'another phone is capturing';
  end if;
  if (select count(*) from public.match_events e where e.match_id = m.id
      and e.state <> 'held' and e.id = any (expected)) <> cardinality(expected) then
    raise exception 'some captures were not sent';
  end if;
  perform private.refresh_score(m.id);
  select * into result from public.matches where id = m.id;
  if result.home_score = result.away_score then
    raise exception 'a match cannot end tied';
  end if;
  perform private.compute_stats(m.id);
  update public.matches set status = 'finished', capture_method = 'digital',
    rules = private.match_rules(m), revision = revision + 1 where id = m.id;
end $$;

-- Corrections to closed results --------------------------------------------------

create function private.log_change(m public.matches, change text, reason text) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_log
    (organization_id, actor_id, table_name, row_id, action, old_data, new_data)
  select m.organization_id, auth.uid(), 'matches', m.id, change,
    jsonb_build_object('status', m.status, 'home_score', m.home_score,
      'away_score', m.away_score),
    jsonb_build_object('status', n.status, 'home_score', n.home_score,
      'away_score', n.away_score, 'reason', reason)
  from public.matches n where n.id = m.id
$$;

create function private.lock_for_correction(match uuid, expected_revision int, reason text)
returns public.matches language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = match for update;
  if m.id is null or not private.can_manage(m.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if m.status <> 'finished' then
    raise exception 'only a finished match can be corrected';
  end if;
  if m.revision <> expected_revision then
    raise exception 'someone else changed this match';
  end if;
  if coalesce(trim(reason), '') = '' then
    raise exception 'a reason is required';
  end if;
  return m;
end $$;

revoke all on function private.log_change(public.matches, text, text),
  private.lock_for_correction(uuid, int, text) from public;

-- All new baskets, fouls and voids at once, or none.
create function public.correct_match(
  match uuid, expected_revision int, items jsonb, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  item jsonb;
  result public.matches;
begin
  -- A retry of a correction that already went through.
  if jsonb_array_length(items) > 0 and not exists (
      select 1 from jsonb_array_elements(items) i
      where not exists (select 1 from public.match_events e
        join public.matches x on x.id = e.match_id
        where e.id = (i ->> 'id')::uuid and e.match_id = correct_match.match
          and private.can_manage(x.organization_id))) then
    return;
  end if;
  m := private.lock_for_correction(match, expected_revision, reason);
  for item in select value from jsonb_array_elements(items) loop
    perform private.insert_event(m, item, null, 'applied');
  end loop;
  perform private.refresh_score(m.id);
  select * into result from public.matches where id = m.id;
  if result.home_score = result.away_score then
    raise exception 'a match cannot end tied';
  end if;
  perform private.compute_stats(m.id);
  update public.matches set revision = revision + 1 where id = m.id;
  perform private.log_change(m, 'correction', trim(reason));
end $$;

create function public.change_to_forfeit(
  match uuid, expected_revision int, home_absent boolean, away_absent boolean, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches := private.lock_for_correction(match, expected_revision, reason);
  score jsonb := private.match_rules(m) -> 'forfeit_score';
begin
  if not (home_absent or away_absent) then
    raise exception 'choose the team that did not show up';
  end if;
  delete from public.match_player_stats s where s.match_id = m.id;
  update public.matches set status = 'forfeit', forfeit_home = home_absent,
      forfeit_away = away_absent, revision = revision + 1,
      home_score = case when home_absent and away_absent then 0
        when home_absent then (score ->> 1)::int else (score ->> 0)::int end,
      away_score = case when home_absent and away_absent then 0
        when away_absent then (score ->> 1)::int else (score ->> 0)::int end
    where id = m.id;
  perform private.log_change(m, 'forfeit', trim(reason));
end $$;

-- A match with captures goes back to being played.
create or replace function public.cancel_forfeit(match uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  played boolean := exists (select 1 from private.active_events(match));
begin
  update public.matches set
      status = case when played then 'in_progress' else 'scheduled' end::public.match_status,
      forfeit_home = false, forfeit_away = false, revision = revision + 1,
      home_score = null, away_score = null
    where id = match and status = 'forfeit' and private.can_manage(organization_id);
  if not found then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if played then
    perform private.refresh_score(match);
  end if;
end $$;

do $$
declare f text;
begin
  foreach f in array array['open_sheet(uuid, uuid, boolean)', 'get_sheet(uuid)',
    'save_attendance(uuid, uuid, uuid[])', 'sync_events(uuid, uuid, jsonb)',
    'finish_match(uuid, uuid, uuid[])', 'correct_match(uuid, int, jsonb, text)',
    'change_to_forfeit(uuid, int, boolean, boolean, text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
