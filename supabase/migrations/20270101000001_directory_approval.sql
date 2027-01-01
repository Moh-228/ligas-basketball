-- Anyone can browse every league and open a match. New accounts do nothing until
-- the platform administrator approves them.

-- Approval ------------------------------------------------------------------------

alter table public.profiles add column approved_at timestamptz;
-- Whoever already had an account keeps working.
update public.profiles set approved_at = now();

-- The name comes from the sign-up form.
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
    values (new.id, left(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      split_part(new.email, '@', 1), ''), 80))
    on conflict do nothing;
  return new;
end $$;

-- "Disabled" now also covers an account still waiting for approval, so every
-- permission helper refuses it. Administrators are named with SQL and need none.
create or replace function private.is_disabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p
    where p.id = auth.uid() and (p.disabled_at is not null
      or (p.approved_at is null
        and not exists (select 1 from public.platform_admins a where a.user_id = p.id))))
$$;

create or replace function public.my_account() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'admin', private.is_platform_admin(),
    'disabled', coalesce((select disabled_at is not null from public.profiles
      where id = auth.uid()), false),
    'pending', coalesce((select approved_at is null from public.profiles
      where id = auth.uid()), false) and not private.is_platform_admin())
$$;

drop function public.admin_users(text);
create function public.admin_users(search text default '')
returns table (user_id uuid, email text, display_name text, created_at timestamptz,
  disabled boolean, pending boolean, verified boolean, admin boolean, leagues jsonb,
  scoring bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_admin();
  return query
    select p.id, u.email::text, p.display_name, p.created_at, p.disabled_at is not null,
      p.approved_at is null and a.user_id is null,
      u.email_confirmed_at is not null,
      a.user_id is not null,
      coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name)
        from public.memberships m join public.organizations o on o.id = m.organization_id
        where m.user_id = p.id and m.role = 'organizer'), '[]'),
      (select count(*) from public.memberships m
        where m.user_id = p.id and m.role = 'scorer' and m.status = 'active')
    from public.profiles p
    join auth.users u on u.id = p.id
    left join public.platform_admins a on a.user_id = p.id
    where position(lower(trim(search)) in lower(coalesce(u.email, '') || ' ' || p.display_name)) > 0
      or trim(search) = ''
    -- Who is waiting goes first, so the limit never hides them.
    order by (p.approved_at is null and a.user_id is null
        and u.email_confirmed_at is not null) desc, p.created_at desc, u.email
    limit 50;
end $$;

create function public.admin_approve_user(target uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_admin();
  update public.profiles p set approved_at = coalesce(p.approved_at, now())
    from auth.users u
    where p.id = target and u.id = p.id and u.email_confirmed_at is not null;
  if not found then
    raise exception 'email not verified';
  end if;
end $$;

-- Public --------------------------------------------------------------------------

create function public.public_directory(search text default '')
returns table (slug text, name text, divisions bigint)
language sql stable security definer set search_path = '' as $$
  select o.slug, o.name,
    (select count(*) from public.divisions d where d.organization_id = o.id)
  from public.organizations o
  where trim(search) = ''
    or position(lower(trim(search)) in lower(o.name || ' ' || o.slug)) > 0
  order by lower(o.name), o.slug
  limit 100
$$;

-- One match: its score, by periods when the captures add up to it, and the numbers
-- of both teams. Stats exist only once the match is finished.
create function public.public_match(league_slug text, match uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with m as (
    select m.*, o.timezone, d.abbreviate_player_names as abbreviate, c.name as competition,
      c.modality, cat.name as category, d.branch
    from public.organizations o
    join public.matches m on m.organization_id = o.id
    join public.divisions d on d.id = m.division_id
    join public.competitions c on c.id = d.competition_id
    join public.categories cat on cat.id = d.category_id
    where o.slug = league_slug and m.id = public_match.match
  ), periods as (
    select e.period,
      coalesce(sum(e.points) filter (where e.team_id = m.home_team_id), 0)::int as home,
      coalesce(sum(e.points) filter (where e.team_id = m.away_team_id), 0)::int as away
    from m cross join lateral private.active_events(m.id) e
    where e.period is not null
    group by e.period
  )
  select jsonb_build_object(
    'competition', m.competition, 'category', m.category, 'branch', m.branch,
    'modality', m.modality, 'status', m.status,
    'home_score', m.home_score, 'away_score', m.away_score,
    'venue', (select v.name from public.venues v where v.id = m.venue_id),
    'local_date', to_char(m.scheduled_at at time zone m.timezone, 'YYYY-MM-DD'),
    'local_time', to_char(m.scheduled_at at time zone m.timezone, 'HH24:MI'),
    -- A corrected sheet may no longer match its periods; then none are shown.
    'periods', case when m.status = 'finished'
        and (select sum(home) from periods) = m.home_score
        and (select sum(away) from periods) = m.away_score
      then (select jsonb_agg(to_jsonb(p) order by p.period) from periods p)
      else '[]'::jsonb end,
    'teams', (select jsonb_agg(jsonb_build_object('team_id', t.id, 'name', t.name,
        'players', (select coalesce(jsonb_agg(jsonb_build_object(
              'player_id', p.id, 'jersey', r.jersey_number,
              'name', trim(p.first_name || ' ' || case
                when m.abbreviate and p.last_name <> '' then left(p.last_name, 1) || '.'
                else p.last_name end),
              'points', s.points, 'made_1', s.made_1, 'made_2', s.made_2,
              'made_3', s.made_3, 'fouls', s.fouls)
            order by s.points desc nulls last, p.first_name, p.last_name), '[]')
          from public.match_player_stats s
          join public.players p on p.id = s.player_id
          join public.roster_entries r on r.team_id = s.team_id and r.player_id = s.player_id
          where s.match_id = m.id and s.team_id = t.id and m.status = 'finished'))
        order by (t.id = m.home_team_id) desc)
      from public.teams t where t.id in (m.home_team_id, m.away_team_id)))
  from m
$$;

revoke all on function public.admin_users(text), public.admin_approve_user(uuid),
  public.public_directory(text), public.public_match(text, uuid) from public, anon;
grant execute on function public.admin_users(text), public.admin_approve_user(uuid)
  to authenticated;
grant execute on function public.public_directory(text), public.public_match(text, uuid)
  to anon, authenticated;
