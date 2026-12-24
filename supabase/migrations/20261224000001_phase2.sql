-- Phase 2: create leagues, invite scorers, transfer or delete on account removal,
-- roster helper and player photo storage.

-- Creates a league with the caller as organizer. Only the first league a user
-- organizes gets a trial; the next ones wait for manual activation.
create function public.create_organization(league_name text, league_slug text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  org uuid;
  first_league boolean;
begin
  if me is null then
    raise exception 'not signed in' using errcode = 'insufficient_privilege';
  end if;
  first_league := not exists (select 1 from public.memberships
    where user_id = me and role = 'organizer');
  insert into public.organizations (name, slug)
    values (trim(league_name), lower(trim(league_slug))) returning id into org;
  insert into public.memberships (organization_id, user_id, role) values (org, me, 'organizer');
  insert into public.subscriptions (organization_id, status, trial_ends_at)
    values (org, case when first_league then 'trial' else 'expired' end::public.subscription_status,
      case when first_league then now() + interval '30 days' end);
  return org;
end $$;

-- Leagues of the caller. Scorers cannot read subscriptions, but need to know
-- whether the league accepts writes.
create function public.my_leagues()
returns table (organization_id uuid, name text, slug text, role public.member_role,
  writable boolean)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name, o.slug, m.role, private.org_is_writable(o.id)
  from public.memberships m join public.organizations o on o.id = m.organization_id
  where m.user_id = auth.uid() and m.status = 'active'
  order by o.name
$$;

-- Invitations ----------------------------------------------------------------

create function private.hash_code(code text) returns text
language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(upper(trim(code)), 'UTF8')), 'hex')
$$;

-- Invitations are only created here, so codes are always random.
revoke insert on public.invitations from authenticated;
drop policy organizer_insert on public.invitations;

-- Returns the code once; only its hash is stored.
create function public.create_invitation(org uuid, invitee_email text default null)
returns text language plpgsql security definer set search_path = '' as $$
declare
  code text;
begin
  if not private.can_manage(org) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  code := upper(substr(encode(sha256(uuid_send(gen_random_uuid())), 'hex'), 1, 10));
  insert into public.invitations (organization_id, email, code_hash, expires_at)
    values (org, nullif(lower(trim(invitee_email)), ''), private.hash_code(code),
      now() + interval '7 days');
  return code;
end $$;

create function private.redeem_invitation(invitation uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  inv public.invitations;
begin
  select * into inv from public.invitations where id = invitation for update;
  if me is null or inv.id is null or inv.accepted_at is not null or inv.expires_at <= now()
    or (inv.email is not null and inv.email is distinct from
      (select lower(u.email) from auth.users u where u.id = me)) then
    raise exception 'invalid invitation';
  end if;
  if not private.org_is_writable(inv.organization_id) then
    raise exception 'league is read only';
  end if;
  -- An organizer stays organizer; a revoked scorer is reactivated.
  insert into public.memberships (organization_id, user_id, role)
    values (inv.organization_id, me, 'scorer')
    on conflict (organization_id, user_id) do update set status = 'active';
  update public.invitations set accepted_by = me, accepted_at = now() where id = inv.id;
  return inv.organization_id;
end $$;

create function public.accept_invitation(code text) returns uuid
language sql security definer set search_path = '' as $$
  select private.redeem_invitation(
    (select id from public.invitations where code_hash = private.hash_code(code)))
$$;

-- Invitations sent to the caller's email, so no code has to be typed.
create function public.my_invitations()
returns table (invitation_id uuid, league_name text, expires_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, o.name, i.expires_at
  from public.invitations i
  join public.organizations o on o.id = i.organization_id
  join auth.users u on u.id = auth.uid() and lower(u.email) = i.email
  where i.accepted_at is null and i.expires_at > now()
$$;

create function public.accept_invitation_by_id(invitation uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.my_invitations() m where m.invitation_id = invitation) then
    raise exception 'invalid invitation';
  end if;
  return private.redeem_invitation(invitation);
end $$;

-- Account deletion -------------------------------------------------------------

-- What the organizer is told before deleting the account.
create function public.account_deletion_preview()
returns table (organization_id uuid, name text, teams bigint, matches bigint, scorers bigint)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name,
    (select count(*) from public.teams t where t.organization_id = o.id),
    (select count(*) from public.matches x where x.organization_id = o.id),
    (select count(*) from public.memberships s where s.organization_id = o.id
      and s.role = 'scorer' and s.status = 'active')
  from public.memberships m join public.organizations o on o.id = m.organization_id
  where m.user_id = auth.uid() and m.role = 'organizer'
$$;

-- Allowed even when expired. The subscription stays with the league.
create function public.transfer_league(org uuid, new_organizer uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_organizer(org) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from public.memberships where organization_id = org
      and user_id = new_organizer and role = 'scorer' and status = 'active') then
    raise exception 'the new organizer must be an active scorer of the league';
  end if;
  update public.memberships set role = 'scorer'
    where organization_id = org and user_id = auth.uid();
  update public.memberships set role = 'organizer'
    where organization_id = org and user_id = new_organizer;
end $$;

-- Deletes the caller's leagues before the account is removed. The list must name
-- every league still organized, so nothing is deleted by omission.
create function public.delete_my_leagues(league_ids uuid[])
returns setof uuid language plpgsql security definer set search_path = '' as $$
declare
  mine uuid[] := array(select organization_id from public.memberships
    where user_id = auth.uid() and role = 'organizer');
begin
  if auth.uid() is null or not (mine <@ league_ids and league_ids <@ mine) then
    raise exception 'confirm every league you organize, or transfer it first';
  end if;
  return query delete from public.organizations where id = any (mine) returning id;
end $$;

-- A league can never be left without its organizer.
create function private.protect_organizer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.memberships where user_id = old.id and role = 'organizer') then
    raise exception 'transfer or delete your leagues first';
  end if;
  return old;
end $$;

create trigger profiles_protect_organizer before delete on public.profiles
  for each row execute function private.protect_organizer();

-- Roster -----------------------------------------------------------------------

-- Creates the player (unless given) and adds it to the team in one step.
-- Runs as the caller, so row level security applies.
create function public.add_player_to_team(
  team uuid, jersey text, first_name text default null, last_name text default '',
  existing_player uuid default null)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare
  t public.teams;
  player uuid := existing_player;
begin
  select * into t from public.teams where id = team;
  if t.id is null then
    raise exception 'team not found';
  end if;
  if player is null then
    insert into public.players (organization_id, first_name, last_name)
      values (t.organization_id, trim(first_name), trim(last_name)) returning id into player;
  end if;
  insert into public.roster_entries (organization_id, division_id, team_id, player_id, jersey_number)
    values (t.organization_id, t.division_id, t.id, player, jersey)
    on conflict (organization_id, team_id, player_id)
    do update set active = true, jersey_number = excluded.jersey_number;
  return player;
end $$;

-- Grants -----------------------------------------------------------------------

do $$
declare f text;
begin
  foreach f in array array['create_organization(text, text)', 'my_leagues()',
    'create_invitation(uuid, text)', 'accept_invitation(text)', 'my_invitations()',
    'accept_invitation_by_id(uuid)', 'account_deletion_preview()',
    'transfer_league(uuid, uuid)', 'delete_my_leagues(uuid[])',
    'add_player_to_team(uuid, text, text, text, uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function private.hash_code(text), private.redeem_invitation(uuid),
  private.protect_organizer() from public;

-- Player photos: private bucket, path "<organization_id>/<player_id>.<ext>".
insert into storage.buckets (id, name, public) values ('player-photos', 'player-photos', false)
  on conflict (id) do nothing;

-- Text comparison, so a malformed path is denied instead of failing a cast.
create function private.owns_path(path text, needs_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.memberships m
    where m.organization_id::text = split_part(path, '/', 1) and m.user_id = auth.uid()
      and m.status = 'active'
      and (not needs_write or private.can_manage(m.organization_id)))
$$;
revoke all on function private.owns_path(text, boolean) from public;
grant execute on function private.owns_path(text, boolean) to authenticated;

create policy player_photos_read on storage.objects for select to authenticated
  using (bucket_id = 'player-photos' and private.owns_path(name, false));
create policy player_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'player-photos' and private.owns_path(name, true));
create policy player_photos_update on storage.objects for update to authenticated
  using (bucket_id = 'player-photos' and private.owns_path(name, true))
  with check (bucket_id = 'player-photos' and private.owns_path(name, true));
create policy player_photos_delete on storage.objects for delete to authenticated
  using (bucket_id = 'player-photos' and private.owns_path(name, true));
