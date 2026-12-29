-- Platform administrator: manages every league and account. An admin is a normal
-- account listed in platform_admins, which only SQL can write (docs/ADMINISTRADOR.md).

alter table public.profiles add column disabled_at timestamptz;

create function private.is_disabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles where id = auth.uid() and disabled_at is not null)
$$;
revoke all on function private.is_disabled() from public;
grant execute on function private.is_disabled() to authenticated;

create or replace function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
    and not private.is_disabled()
$$;

-- The permission helpers every policy and function goes through: a disabled account
-- has none, and an admin has the organizer's in every league.
create or replace function private.is_member(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or (not private.is_disabled() and exists (
    select 1 from public.memberships
    where organization_id = org and user_id = auth.uid() and status = 'active'))
$$;

create or replace function private.is_organizer(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or (not private.is_disabled() and exists (
    select 1 from public.memberships
    where organization_id = org and user_id = auth.uid()
      and role = 'organizer' and status = 'active'))
$$;

-- An expired subscription does not stop the admin from fixing the league.
create or replace function private.org_is_writable(org uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or coalesce((
    select case status
      when 'trial' then now() < trial_ends_at
      when 'active' then current_period_end is null
        or now() < current_period_end + interval '7 days'
      when 'grace' then now() < grace_ends_at
      when 'cancelled' then now() < current_period_end
      else false
    end
    from public.subscriptions where organization_id = org), false)
$$;

create or replace function private.may_hold(m public.matches) returns boolean
language sql stable security definer set search_path = '' as $$
  select not private.is_disabled() and (
    exists (select 1 from public.memberships s
      where s.organization_id = m.organization_id and s.user_id = auth.uid()
        and (s.status <> 'active' or not private.org_is_writable(m.organization_id)))
    or exists (select 1 from public.match_captures c
      where c.match_id = m.id and c.user_id = auth.uid()))
$$;

create or replace function private.owns_path(path text, needs_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin() or (not private.is_disabled() and exists (
    select 1 from public.memberships m
    where m.organization_id::text = split_part(path, '/', 1) and m.user_id = auth.uid()
      and m.status = 'active'
      and (not needs_write or private.can_manage(m.organization_id))))
$$;

-- Stops a disabled account from creating a league or accepting an invitation.
create function private.block_disabled() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if private.is_disabled() then
    raise exception 'account disabled' using errcode = 'insufficient_privilege';
  end if;
  return new;
end $$;
revoke all on function private.block_disabled() from public;
create trigger memberships_block_disabled before insert or update on public.memberships
  for each row execute function private.block_disabled();

-- With a league id: that one league, which an admin gets even without belonging to it.
drop function public.my_leagues();
create function public.my_leagues(league uuid default null)
returns table (organization_id uuid, name text, slug text, role public.member_role,
  writable boolean)
language sql stable security definer set search_path = '' as $$
  select o.id, o.name, o.slug,
    case when private.is_platform_admin() then 'organizer'::public.member_role else m.role end,
    private.org_is_writable(o.id)
  from public.organizations o
  left join public.memberships m on m.organization_id = o.id
    and m.user_id = auth.uid() and m.status = 'active'
  where not private.is_disabled()
    and (my_leagues.league is null or o.id = my_leagues.league)
    and (m.user_id is not null
      or (my_leagues.league is not null and private.is_platform_admin()))
  order by o.name
$$;

-- The current organizer steps down, whoever asks for it (the organizer or an admin).
create or replace function public.transfer_league(org uuid, new_organizer uuid)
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
    where organization_id = org and role = 'organizer';
  update public.memberships set role = 'organizer'
    where organization_id = org and user_id = new_organizer;
end $$;

create or replace function public.match_list(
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
    case when me.role = 'organizer' or m.scorer_user_id = me.user_id
      or private.is_platform_admin() then p.display_name end,
    m.status, m.home_score, m.away_score, m.forfeit_home, m.forfeit_away,
    s.id, s.round,
    (select max(x.round) from public.playoff_series x where x.division_id = m.division_id),
    s.is_third_place, m.series_game
  from public.matches m
  left join public.memberships me on me.organization_id = m.organization_id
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
  -- A platform admin reaches any league, but only by naming it.
  where private.is_member(m.organization_id)
    and (match_list.org is null or m.organization_id = match_list.org)
    and (match_list.division is null or m.division_id = match_list.division)
    and (match_list.match is null or m.id = match_list.match)
    and (coalesce(match_list.org, match_list.division, match_list.match) is not null
      or me.role = 'organizer' or m.scorer_user_id = me.user_id)
  order by m.scheduled_at nulls last, m.round, s.round, s.position, m.series_game, h.name
$$;

-- What the app needs to know about the caller's own account.
create function public.my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'admin', private.is_platform_admin(), 'disabled', private.is_disabled())
$$;

-- Administration ----------------------------------------------------------------

create function private.require_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.is_platform_admin() then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
end $$;

-- Admins cannot disable or delete themselves or each other, so none can be locked out.
create function private.require_manageable(target uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if exists (select 1 from public.platform_admins where user_id = target) then
    raise exception 'not allowed' using errcode = 'insufficient_privilege';
  end if;
end $$;

create function public.admin_users(search text default '')
returns table (user_id uuid, email text, display_name text, created_at timestamptz,
  disabled boolean, admin boolean, leagues jsonb, scoring bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select p.id, u.email::text, p.display_name, p.created_at, p.disabled_at is not null,
      exists (select 1 from public.platform_admins a where a.user_id = p.id),
      coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name)
        from public.memberships m join public.organizations o on o.id = m.organization_id
        where m.user_id = p.id and m.role = 'organizer'), '[]'),
      (select count(*) from public.memberships m
        where m.user_id = p.id and m.role = 'scorer' and m.status = 'active')
    from public.profiles p join auth.users u on u.id = p.id
    where position(lower(trim(search)) in lower(coalesce(u.email, '') || ' ' || p.display_name)) > 0
      or trim(search) = ''
    order by p.created_at desc, u.email
    limit 50;
end $$;

create function public.admin_leagues(search text default '')
returns table (organization_id uuid, name text, slug text, organizer_email text,
  status public.subscription_status, ends_at timestamptz, competitions bigint, teams bigint,
  matches bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select o.id, o.name, o.slug, u.email::text, s.status,
      case s.status when 'trial' then s.trial_ends_at when 'grace' then s.grace_ends_at
        when 'expired' then null else s.current_period_end end,
      (select count(*) from public.competitions c where c.organization_id = o.id),
      (select count(*) from public.teams t where t.organization_id = o.id),
      (select count(*) from public.matches x where x.organization_id = o.id)
    from public.organizations o
    left join public.memberships m on m.organization_id = o.id and m.role = 'organizer'
    left join auth.users u on u.id = m.user_id
    left join public.subscriptions s on s.organization_id = o.id
    where position(lower(trim(search)) in
        lower(o.name || ' ' || o.slug || ' ' || coalesce(u.email, ''))) > 0
      or trim(search) = ''
    order by o.name
    limit 50;
end $$;

-- Banning stops new sign-ins; dropping the sessions stops the open ones from renewing.
-- Until the current token expires, the helpers above already refuse everything.
create function public.admin_set_user_disabled(target uuid, disabled boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_manageable(target);
  update public.profiles set disabled_at = case when disabled then now() end where id = target;
  if not found then
    raise exception 'user not found';
  end if;
  update auth.users set banned_until = case when disabled then now() + interval '100 years' end
    where id = target;
  if disabled then
    delete from auth.sessions where user_id = target;
  end if;
end $$;

-- The list must name every league the user organizes: they are deleted with the account.
create function public.admin_delete_user(target uuid, league_ids uuid[])
returns void language plpgsql security definer set search_path = '' as $$
declare
  theirs uuid[] := array(select organization_id from public.memberships
    where user_id = target and role = 'organizer');
begin
  perform private.require_manageable(target);
  if not (theirs <@ league_ids and league_ids <@ theirs) then
    raise exception 'their leagues changed';
  end if;
  delete from public.organizations where id = any (theirs);
  delete from auth.users where id = target;
end $$;

create function public.admin_delete_league(org uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  delete from public.organizations where id = org;
  if not found then
    raise exception 'league not found';
  end if;
end $$;

-- Adds months to the subscription, counted from what is left of it. 0 ends it now.
create function public.admin_set_subscription(org uuid, months int)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  if months is null or months < 0 or months > 120 then
    raise exception 'invalid months';
  end if;
  update public.subscriptions set
      status = case when months = 0 then 'expired' else 'active' end::public.subscription_status,
      current_period_end = case when months = 0 then now()
        else greatest(now(), coalesce(current_period_end, now())) + make_interval(months => months)
      end,
      provider = 'manual', updated_at = now()
    where organization_id = org;
  if not found then
    raise exception 'league not found';
  end if;
end $$;

revoke all on function private.require_admin(), private.require_manageable(uuid) from public;

do $$
declare f text;
begin
  foreach f in array array['my_leagues(uuid)', 'my_account()', 'admin_users(text)',
    'admin_leagues(text)', 'admin_set_user_disabled(uuid, boolean)',
    'admin_delete_user(uuid, uuid[])', 'admin_delete_league(uuid)',
    'admin_set_subscription(uuid, int)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
