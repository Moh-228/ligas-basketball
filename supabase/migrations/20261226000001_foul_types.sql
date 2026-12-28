-- The official FIBA and 3x3 scoresheets record what kind of foul it was and the
-- time-outs.

alter type public.event_kind add value 'timeout';

-- P personal, T technical, U unsportsmanlike, D disqualifying; C and B are the
-- coach's technicals. Fouls captured before this have none and count as personal.
alter table public.match_events
  add column foul_type text check (foul_type in ('P', 'T', 'U', 'D', 'C', 'B')),
  add constraint match_events_foul_type check (foul_type is null or kind::text = 'foul'),
  -- Time-outs and coach fouls belong to the team, not to a player.
  add constraint match_events_team_only check (player_id is null
    or (kind::text <> 'timeout' and coalesce(foul_type, 'P') not in ('C', 'B')));

create or replace function private.insert_event(
  m public.matches, item jsonb, device uuid, event_state text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  target uuid := (item ->> 'voided_event_id')::uuid;
  new_state text := event_state;
  foul text := case when item ->> 'kind' = 'foul'
    then coalesce(item ->> 'foul_type', 'P') else item ->> 'foul_type' end;
begin
  if ((item ->> 'points')::int = 3 or foul in ('C', 'B')) and exists (
      select 1 from public.divisions d
      join public.competitions c on c.id = d.competition_id
      where d.id = m.division_id and c.modality = '3x3') then
    if foul is null then
      raise exception '3x3 has no 3-point baskets';
    end if;
    raise exception '3x3 has no coach fouls';
  end if;
  -- Undoing twice (two taps, or two phones) is the same as once. The second one is
  -- still stored, so the phone's captures are all accounted for.
  if target is not null and event_state = 'applied' and exists (select 1 from public.match_events
      where voided_event_id = target and state = 'applied') then
    new_state := 'discarded';
  end if;
  insert into public.match_events (id, organization_id, match_id, kind, team_id, player_id,
      points, period, foul_type, voided_event_id, device_id, device_seq, state, created_by,
      device_created_at)
    values ((item ->> 'id')::uuid, m.organization_id, m.id,
      (item ->> 'kind')::public.event_kind, (item ->> 'team_id')::uuid,
      (item ->> 'player_id')::uuid, (item ->> 'points')::smallint, (item ->> 'period')::smallint,
      foul, target, device, (item ->> 'seq')::int, new_state, auth.uid(),
      coalesce((item ->> 'created_at')::timestamptz, now()));
end $$;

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
        'team_id', team_id, 'player_id', player_id, 'points', points, 'period', period, 'foul_type', foul_type,
        'voided_event_id', voided_event_id) order by server_seq), '[]')
      from public.match_events e where e.match_id = m.id and e.state = 'applied'));
end $$;
