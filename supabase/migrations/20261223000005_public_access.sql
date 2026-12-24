-- Read access without an account. Anonymous users never read tables: only these
-- functions, which take the league slug and return safe columns.
-- No photos, no scorer, no internal notes. Expired leagues stay visible.

create function public.public_league(league_slug text)
returns table (name text, timezone text)
language sql stable security definer set search_path = '' as $$
  select o.name, o.timezone from public.organizations o where o.slug = league_slug
$$;

create function public.public_divisions(league_slug text)
returns table (division_id uuid, competition text, kind public.competition_kind,
  modality public.modality, category text, branch public.branch,
  format public.competition_format)
language sql stable security definer set search_path = '' as $$
  select d.id, c.name, c.kind, c.modality, cat.name, d.branch, d.format
  from public.organizations o
  join public.divisions d on d.organization_id = o.id
  join public.competitions c on c.id = d.competition_id
  join public.categories cat on cat.id = d.category_id
  where o.slug = league_slug
$$;

create function public.public_teams(league_slug text)
returns table (team_id uuid, division_id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select t.id, t.division_id, t.name
  from public.organizations o
  join public.teams t on t.organization_id = o.id
  where o.slug = league_slug
$$;

create function public.public_rosters(league_slug text)
returns table (team_id uuid, player_id uuid, jersey_number text, player_name text)
language sql stable security definer set search_path = '' as $$
  select r.team_id, p.id, r.jersey_number,
    trim(p.first_name || ' ' || case
      when d.abbreviate_player_names and p.last_name <> '' then left(p.last_name, 1) || '.'
      else p.last_name end)
  from public.organizations o
  join public.roster_entries r on r.organization_id = o.id and r.active
  join public.divisions d on d.id = r.division_id
  join public.players p on p.id = r.player_id
  where o.slug = league_slug
$$;

create function public.public_matches(league_slug text)
returns table (match_id uuid, division_id uuid, home_team_id uuid, away_team_id uuid,
  venue text, scheduled_at timestamptz, status public.match_status,
  home_score int, away_score int)
language sql stable security definer set search_path = '' as $$
  select m.id, m.division_id, m.home_team_id, m.away_team_id, v.name, m.scheduled_at,
    m.status, m.home_score, m.away_score
  from public.organizations o
  join public.matches m on m.organization_id = o.id
  left join public.venues v on v.id = m.venue_id
  where o.slug = league_slug
$$;

create function public.public_standings(league_slug text)
returns table (division_id uuid, group_name text, team_id uuid, "position" int,
  played int, wins int, losses int, points_for int, points_against int, table_points int)
language sql stable security definer set search_path = '' as $$
  select s.division_id, g.name, s.team_id, s.position, s.played, s.wins, s.losses,
    s.points_for, s.points_against, s.table_points
  from public.organizations o
  join public.standings s on s.organization_id = o.id
  left join public.groups g on g.id = s.group_id
  where o.slug = league_slug
$$;

create function public.public_playoffs(league_slug text)
returns table (series_id uuid, division_id uuid, round int, "position" int,
  is_third_place boolean, home_seed int, away_seed int, home_team_id uuid,
  away_team_id uuid, winner_team_id uuid, next_series_id uuid)
language sql stable security definer set search_path = '' as $$
  select p.id, p.division_id, p.round, p.position, p.is_third_place, p.home_seed,
    p.away_seed, p.home_team_id, p.away_team_id, p.winner_team_id, p.next_series_id
  from public.organizations o
  join public.playoff_series p on p.organization_id = o.id
  where o.slug = league_slug
$$;

do $$
declare f text;
begin
  foreach f in array array['public_league', 'public_divisions', 'public_teams',
    'public_rosters', 'public_matches', 'public_standings', 'public_playoffs'] loop
    execute format('revoke all on function public.%I(text) from public', f);
    execute format('grant execute on function public.%I(text) to anon, authenticated', f);
  end loop;
end $$;
