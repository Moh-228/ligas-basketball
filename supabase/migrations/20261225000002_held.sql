-- Phase 3, part 3: what arrives late or without permission is kept aside, and the
-- organizer decides what to do with it.

-- May this person leave captures for review? Someone who lost access while offline
-- (revoked scorer, expired league, reassigned match) must not lose them.
create function private.may_hold(m public.matches) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships s
      where s.organization_id = m.organization_id and s.user_id = auth.uid()
        and (s.status <> 'active' or not private.org_is_writable(m.organization_id)))
    or exists (select 1 from public.match_captures c
      where c.match_id = m.id and c.user_id = auth.uid())
$$;

revoke all on function private.may_hold(public.matches) from public;

create or replace function public.sync_events(match uuid, device uuid, items jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  c public.match_captures;
  item jsonb;
  known public.match_events;
  allowed boolean;
  event_state text := 'held';
  applied uuid[] := '{}';
  held uuid[] := '{}';
  rejected jsonb := '[]';
  changed boolean := false;
begin
  select * into m from public.matches where id = match for update;
  allowed := m.id is not null and private.may_score(m);
  if not allowed and (m.id is null or not private.may_hold(m)) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if allowed then
    c := private.claim(m, device);
    if c.user_id = auth.uid() and c.device_id = device
        and m.status in ('scheduled', 'in_progress') then
      event_state := 'applied';
    end if;
  end if;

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

-- The match as one phone saw it: what it captured, plus the organizer's corrections.
create function private.version_score(match uuid, phone uuid, team uuid) returns int
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.points), 0)::int from public.match_events e
  where e.match_id = match and e.team_id = team and e.kind = 'score'
    and e.state <> 'discarded' and (e.device_id = phone or e.device_id is null)
    and not exists (select 1 from public.match_events v
      where v.voided_event_id = e.id and v.state <> 'discarded'
        and (v.device_id = phone or v.device_id is null))
$$;

revoke all on function private.version_score(uuid, uuid, uuid) from public;

create function public.get_held(match uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m public.matches;
begin
  select * into m from public.matches where id = match;
  if m.id is null or not private.is_organizer(m.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object(
      'device_id', h.device_id,
      'holder', (select display_name from public.profiles where id = h.created_by),
      'captures', h.captures,
      'home_score', private.version_score(m.id, h.device_id, m.home_team_id),
      'away_score', private.version_score(m.id, h.device_id, m.away_team_id)
    ) order by h.first_seq), '[]')
    from (select e.device_id, e.created_by, count(*) as captures, min(e.server_seq) as first_seq
      from public.match_events e
      where e.match_id = m.id and e.state = 'held'
      group by e.device_id, e.created_by) h);
end $$;

-- Either drops what a phone sent, or replaces the official captures with that
-- phone's version. "device" is the organizer's phone, which keeps the match.
create function public.resolve_held(match uuid, held_device uuid, use_it boolean, device uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  m public.matches;
  result public.matches;
  e public.match_events;
begin
  select * into m from public.matches where id = match for update;
  if m.id is null or not private.can_manage(m.organization_id) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.match_events x
      where x.match_id = m.id and x.device_id = held_device and x.state = 'held') then
    return; -- a repeated request
  end if;

  if not use_it then
    update public.match_events x set state = 'discarded'
      where x.match_id = m.id and x.device_id = held_device and x.state = 'held';
    perform private.log_change(m, 'held_discarded', null);
    return;
  end if;
  if m.status = 'forfeit' then
    raise exception 'match is closed';
  end if;

  update public.match_events x set state = 'discarded'
    where x.match_id = m.id and x.state = 'applied' and x.device_id <> held_device;
  for e in select * from public.match_events x
      where x.match_id = m.id and x.device_id = held_device and x.state = 'held'
      order by x.device_seq, x.server_seq loop
    update public.match_events x set state =
        case when e.voided_event_id is not null and exists (select 1 from public.match_events v
          where v.voided_event_id = e.voided_event_id and v.state = 'applied')
        then 'discarded' else 'applied' end
      where x.id = e.id;
  end loop;
  perform private.refresh_score(m.id);

  if m.status = 'finished' then
    select * into result from public.matches where id = m.id;
    if result.home_score = result.away_score then
      raise exception 'a match cannot end tied';
    end if;
    perform private.compute_stats(m.id);
    update public.matches set revision = revision + 1 where id = m.id;
  else
    update public.matches set status = 'in_progress', capture_method = 'digital',
      rules = private.match_rules(m) where id = m.id;
    insert into public.match_captures (match_id, organization_id, user_id, device_id)
      values (m.id, m.organization_id, auth.uid(), device)
      on conflict (match_id) do update
        set user_id = auth.uid(), device_id = device, claimed_at = now();
  end if;
  perform private.log_change(m, 'held_applied', null);
end $$;

do $$
declare f text;
begin
  foreach f in array array['get_held(uuid)', 'resolve_held(uuid, uuid, boolean, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
