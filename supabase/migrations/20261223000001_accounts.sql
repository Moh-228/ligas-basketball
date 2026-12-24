-- Accounts, leagues, memberships and subscriptions.

create schema if not exists private;

create type public.member_role as enum ('organizer', 'scorer');
create type public.member_status as enum ('active', 'revoked');
create type public.subscription_status as enum ('trial', 'active', 'grace', 'expired', 'cancelled');
create type public.billing_provider as enum ('manual', 'app_store', 'play', 'web');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table public.platform_admins (
  user_id uuid primary key references public.profiles (id) on delete cascade
);

create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 120),
  -- Public access is by link or code only; there is no league directory.
  slug text not null unique check (slug ~ '^[a-z0-9][a-z0-9-]{2,59}$'),
  timezone text not null default 'America/Mexico_City',
  created_at timestamptz not null default now()
);

create table public.memberships (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role public.member_role not null,
  status public.member_status not null default 'active',
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id)
);
create index on public.memberships (user_id);
-- One subscription holder per league.
create unique index on public.memberships (organization_id) where role = 'organizer';

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email text,
  code_hash text not null unique,
  expires_at timestamptz not null,
  accepted_by uuid references public.profiles (id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table public.subscriptions (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  status public.subscription_status not null,
  provider public.billing_provider not null default 'manual',
  trial_ends_at timestamptz,
  current_period_end timestamptz,
  grace_ends_at timestamptz,
  external_reference text,
  updated_at timestamptz not null default now(),
  check (status <> 'trial' or trial_ends_at is not null),
  check (status <> 'grace' or grace_ends_at is not null),
  check (status <> 'cancelled' or current_period_end is not null)
);

create table public.subscription_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  status public.subscription_status not null,
  provider public.billing_provider not null,
  actor_id uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end $$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

create function private.log_subscription() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.subscription_events (organization_id, status, provider, actor_id)
  values (new.organization_id, new.status, new.provider, auth.uid());
  return new;
end $$;

create trigger subscriptions_log after insert or update on public.subscriptions
  for each row execute function private.log_subscription();
