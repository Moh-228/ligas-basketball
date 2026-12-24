-- Capture, computed results, sheet templates, photo reads and audit.

create type public.event_kind as enum ('score', 'foul', 'void');
create type public.read_status as enum ('pending', 'ready', 'confirmed', 'failed');

-- Append-only log written by the digital sheet. The id comes from the device so
-- that syncing twice cannot duplicate; "undo" is a 'void' event.
create table public.match_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  match_id uuid not null,
  kind public.event_kind not null,
  team_id uuid,
  player_id uuid,
  points smallint check (points between 1 and 3),
  period smallint check (period >= 1),
  voided_event_id uuid,
  device_created_at timestamptz not null default now(),
  created_by uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  check ((kind = 'score') = (points is not null)),
  check ((kind = 'void') = (voided_event_id is not null)),
  check (kind = 'void' or team_id is not null),
  unique (organization_id, id),
  unique (organization_id, match_id, id),
  foreign key (organization_id, match_id)
    references public.matches (organization_id, id) on delete cascade,
  foreign key (organization_id, match_id, voided_event_id)
    references public.match_events (organization_id, match_id, id),
  foreign key (organization_id, team_id, player_id)
    references public.roster_entries (organization_id, team_id, player_id)
);
create index on public.match_events (match_id);

-- Events without a player are not covered by the roster foreign key.
create function private.check_event_team() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.team_id is not null and not exists (select 1 from public.matches m
      where m.id = new.match_id and m.organization_id = new.organization_id
        and new.team_id in (m.home_team_id, m.away_team_id)) then
    raise exception 'team does not play in this match' using errcode = 'check_violation';
  end if;
  return new;
end $$;

create trigger match_events_check before insert or update on public.match_events
  for each row execute function private.check_event_team();

-- Unknown values stay null, never zero.
create table public.match_player_stats (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  match_id uuid not null,
  team_id uuid not null,
  player_id uuid not null,
  made_1 int check (made_1 >= 0),
  made_2 int check (made_2 >= 0),
  made_3 int check (made_3 >= 0),
  points int check (points >= 0),
  fouls int check (fouls >= 0),
  extra jsonb not null default '{}' check (jsonb_typeof(extra) = 'object'),
  unique (organization_id, id),
  unique (match_id, player_id),
  foreign key (organization_id, match_id)
    references public.matches (organization_id, id) on delete cascade,
  foreign key (organization_id, team_id, player_id)
    references public.roster_entries (organization_id, team_id, player_id)
);
create index on public.match_player_stats (organization_id, player_id);

create function private.check_player_stats() returns trigger
language plpgsql set search_path = '' as $$
declare
  m record;
begin
  select mt.home_team_id, mt.away_team_id, c.modality into m
  from public.matches mt
  join public.divisions d on d.id = mt.division_id
  join public.competitions c on c.id = d.competition_id
  where mt.id = new.match_id and mt.organization_id = new.organization_id;

  if not found then
    return new; -- the foreign key reports it
  end if;
  if new.team_id not in (m.home_team_id, m.away_team_id) then
    raise exception 'team does not play in this match' using errcode = 'check_violation';
  end if;
  if m.modality = '3x3' then
    if coalesce(new.made_3, 0) <> 0 then
      raise exception '3x3 has no 3-point baskets' using errcode = 'check_violation';
    end if;
    if new.made_1 is not null and new.made_2 is not null then
      new.made_3 := 0;
    end if;
  end if;
  if new.made_1 is not null and new.made_2 is not null and new.made_3 is not null then
    new.points := new.made_1 + 2 * new.made_2 + 3 * new.made_3;
  end if;
  return new;
end $$;

create trigger match_player_stats_check before insert or update on public.match_player_stats
  for each row execute function private.check_player_stats();

-- Computed by the backend; clients only read.
create table public.standings (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  division_id uuid not null,
  group_id uuid,
  team_id uuid not null,
  position int not null check (position > 0),
  played int not null default 0,
  wins int not null default 0,
  losses int not null default 0,
  forfeits int not null default 0,
  points_for int not null default 0,
  points_against int not null default 0,
  table_points int not null default 0,
  updated_at timestamptz not null default now(),
  primary key (division_id, team_id),
  foreign key (organization_id, division_id, team_id)
    references public.teams (organization_id, division_id, id) on delete cascade,
  foreign key (organization_id, division_id, group_id)
    references public.groups (organization_id, division_id, id) on delete cascade
);

create table public.playoff_series (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  division_id uuid not null,
  round int not null check (round > 0),
  position int not null check (position > 0),
  is_third_place boolean not null default false,
  home_seed int,
  away_seed int,
  home_team_id uuid,
  away_team_id uuid,
  winner_team_id uuid check (winner_team_id in (home_team_id, away_team_id)),
  next_series_id uuid,
  unique (organization_id, id),
  unique (organization_id, division_id, id),
  unique (division_id, round, position, is_third_place),
  foreign key (organization_id, division_id)
    references public.divisions (organization_id, id) on delete cascade,
  foreign key (organization_id, division_id, home_team_id)
    references public.teams (organization_id, division_id, id),
  foreign key (organization_id, division_id, away_team_id)
    references public.teams (organization_id, division_id, id),
  foreign key (organization_id, division_id, next_series_id)
    references public.playoff_series (organization_id, division_id, id)
);

alter table public.matches
  add column playoff_series_id uuid,
  add foreign key (organization_id, division_id, playoff_series_id)
    references public.playoff_series (organization_id, division_id, id);

create table public.sheet_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null,
  unique (organization_id, id)
);

create table public.sheet_template_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  template_id uuid not null,
  version int not null check (version > 0),
  reference_image_path text not null,
  fields jsonb not null,
  marks jsonb not null,
  approved_at timestamptz,
  unique (organization_id, id),
  unique (template_id, version),
  foreign key (organization_id, template_id)
    references public.sheet_templates (organization_id, id) on delete cascade
);

create table public.sheet_reads (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  match_id uuid not null,
  template_version_id uuid,
  photo_paths text[] not null check (cardinality(photo_paths) > 0),
  model text,
  result jsonb,
  status public.read_status not null default 'pending',
  created_by uuid references public.profiles (id) on delete set null,
  confirmed_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, match_id)
    references public.matches (organization_id, id) on delete cascade,
  foreign key (organization_id, template_version_id)
    references public.sheet_template_versions (organization_id, id)
);

create table public.sheet_read_corrections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  sheet_read_id uuid not null,
  field_path text not null,
  read_value jsonb,
  corrected_value jsonb,
  foreign key (organization_id, sheet_read_id)
    references public.sheet_reads (organization_id, id) on delete cascade
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  actor_id uuid references public.profiles (id) on delete set null,
  table_name text not null,
  row_id uuid not null,
  action text not null,
  old_data jsonb,
  new_data jsonb,
  created_at timestamptz not null default now()
);
create index on public.audit_log (organization_id, created_at);

-- Records changes made to finished matches and their stats.
create function private.audit_finished_match() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := to_jsonb(old);
  n jsonb := case when tg_op = 'DELETE' then null else to_jsonb(new) end;
  finished boolean;
begin
  if tg_table_name = 'matches' then
    finished := o ->> 'status' in ('finished', 'forfeit');
  else
    finished := exists (select 1 from public.matches m
      where m.id = (o ->> 'match_id')::uuid and m.status in ('finished', 'forfeit'));
  end if;
  -- The league check skips rows removed because the whole league is being deleted.
  if finished and exists (select 1 from public.organizations g
      where g.id = (o ->> 'organization_id')::uuid) then
    insert into public.audit_log
      (organization_id, actor_id, table_name, row_id, action, old_data, new_data)
    values ((o ->> 'organization_id')::uuid, auth.uid(), tg_table_name,
      (o ->> 'id')::uuid, lower(tg_op), o, n);
  end if;
  return null;
end $$;

create trigger matches_audit after update or delete on public.matches
  for each row execute function private.audit_finished_match();
create trigger match_player_stats_audit after update or delete on public.match_player_stats
  for each row execute function private.audit_finished_match();
