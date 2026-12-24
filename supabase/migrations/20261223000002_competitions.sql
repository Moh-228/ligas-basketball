-- Competitions, teams, players and matches.
-- Composite foreign keys (organization_id, ...) make cross-league references impossible.

create type public.competition_kind as enum ('league', 'tournament');
create type public.modality as enum ('3x3', '5x5');
create type public.branch as enum ('men', 'women', 'mixed');
create type public.competition_format as enum ('round_robin', 'groups_playoffs', 'single_elimination');
create type public.match_status as enum ('scheduled', 'in_progress', 'finished', 'forfeit');
create type public.capture_method as enum ('digital', 'photo', 'manual');

create table public.competitions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  kind public.competition_kind not null,
  modality public.modality not null,
  rules jsonb not null default '{}' check (jsonb_typeof(rules) = 'object'),
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);

-- Defaults per modality; anything provided by the organizer wins.
create function private.default_rules() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.rules := case new.modality
    when '5x5' then '{"periods":4,"period_minutes":10,"overtime":true,"personal_foul_limit":5,
      "win_points":2,"loss_points":1,"forfeit_points":0,"forfeit_score":[20,0]}'::jsonb
    else '{"periods":1,"period_minutes":10,"target_score":21,"team_foul_control":true,
      "forfeit_score":[21,0]}'::jsonb
  end || new.rules;
  return new;
end $$;

create trigger competitions_default_rules before insert on public.competitions
  for each row execute function private.default_rules();

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  unique (organization_id, id),
  unique (organization_id, name)
);

-- One competition + category + branch: it has its own teams, schedule, standings and playoffs.
create table public.divisions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  competition_id uuid not null,
  category_id uuid not null,
  branch public.branch not null,
  format public.competition_format not null,
  tiebreakers text[] not null default '{head_to_head,point_diff,points_for}'
    check (tiebreakers <@ array['head_to_head', 'point_diff', 'points_for']),
  -- null = use the default computed from the number of teams.
  playoff_qualifiers int check (playoff_qualifiers between 2 and 64),
  playoff_allow_byes boolean not null default false,
  series_length int not null default 1 check (series_length in (1, 3)),
  third_place_match boolean not null default false,
  qualifiers_per_group int check (qualifiers_per_group > 0),
  abbreviate_player_names boolean not null default false,
  constraint playoff_size_needs_byes check (
    playoff_qualifiers is null or playoff_allow_byes or playoff_qualifiers in (2, 4, 8, 16, 32)
  ),
  unique (organization_id, id),
  unique (competition_id, category_id, branch),
  foreign key (organization_id, competition_id)
    references public.competitions (organization_id, id) on delete cascade,
  foreign key (organization_id, category_id)
    references public.categories (organization_id, id)
);

create table public.teams (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  division_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 80),
  unique (organization_id, id),
  unique (organization_id, division_id, id),
  unique (division_id, name),
  foreign key (organization_id, division_id)
    references public.divisions (organization_id, id) on delete cascade
);

-- Minimal data on purpose: there may be minors. No birth date.
create table public.players (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  first_name text not null check (length(trim(first_name)) between 1 and 60),
  last_name text not null default '' check (length(last_name) <= 60),
  photo_path text,
  unique (organization_id, id)
);

create table public.roster_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  division_id uuid not null,
  team_id uuid not null,
  player_id uuid not null,
  -- Text because "0" and "00" are different numbers.
  jersey_number text not null check (jersey_number ~ '^(0|00|[1-9][0-9]?)$'),
  active boolean not null default true,
  unique (organization_id, id),
  unique (organization_id, team_id, player_id),
  foreign key (organization_id, division_id, team_id)
    references public.teams (organization_id, division_id, id) on delete cascade,
  foreign key (organization_id, player_id)
    references public.players (organization_id, id) on delete cascade
);
-- A player is in at most one team per division, and numbers do not repeat in a team.
create unique index on public.roster_entries (division_id, player_id) where active;
create unique index on public.roster_entries (team_id, jersey_number) where active;

create table public.venues (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 80),
  unique (organization_id, id)
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  division_id uuid not null,
  name text not null,
  unique (organization_id, id),
  unique (organization_id, division_id, id),
  unique (division_id, name),
  foreign key (organization_id, division_id)
    references public.divisions (organization_id, id) on delete cascade
);

create table public.group_teams (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  division_id uuid not null,
  group_id uuid not null,
  team_id uuid not null,
  primary key (group_id, team_id),
  unique (division_id, team_id),
  foreign key (organization_id, division_id, group_id)
    references public.groups (organization_id, division_id, id) on delete cascade,
  foreign key (organization_id, division_id, team_id)
    references public.teams (organization_id, division_id, id) on delete cascade
);

create table public.matches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  division_id uuid not null,
  group_id uuid,
  home_team_id uuid not null,
  away_team_id uuid not null,
  venue_id uuid,
  scheduled_at timestamptz,
  scorer_user_id uuid,
  status public.match_status not null default 'scheduled',
  home_score int check (home_score >= 0),
  away_score int check (away_score >= 0),
  forfeit_home boolean not null default false,
  forfeit_away boolean not null default false,
  capture_method public.capture_method,
  score_note text,
  check (home_team_id <> away_team_id),
  check (status <> 'finished' or (home_score is not null and away_score is not null)),
  check ((status = 'forfeit') = (forfeit_home or forfeit_away)),
  unique (organization_id, id),
  foreign key (organization_id, division_id)
    references public.divisions (organization_id, id) on delete cascade,
  foreign key (organization_id, division_id, group_id)
    references public.groups (organization_id, division_id, id),
  foreign key (organization_id, division_id, home_team_id)
    references public.teams (organization_id, division_id, id),
  foreign key (organization_id, division_id, away_team_id)
    references public.teams (organization_id, division_id, id),
  foreign key (organization_id, venue_id)
    references public.venues (organization_id, id),
  foreign key (organization_id, scorer_user_id)
    references public.memberships (organization_id, user_id) on delete set null (scorer_user_id)
);
create index on public.matches (organization_id, scheduled_at);
create index on public.matches (scorer_user_id);
