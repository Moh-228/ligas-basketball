-- What the public screens were missing: the match list says its round, group and
-- playoff stage, and the table says how ties were settled. Still no private columns.

-- Minors may play: from now on last names are abbreviated unless the organizer
-- turns it off. Existing divisions keep their setting.
alter table public.divisions alter column abbreviate_player_names set default true;

drop function public.public_matches(text);
create function public.public_matches(league_slug text)
returns table (match_id uuid, division_id uuid, home_team_id uuid, away_team_id uuid,
  venue text, scheduled_at timestamptz, status public.match_status,
  home_score int, away_score int, round int, group_name text,
  local_date text, local_time text,
  series_id uuid, series_round int, series_rounds int, third_place boolean, series_game int)
language sql stable security definer set search_path = '' as $$
  select m.id, m.division_id, m.home_team_id, m.away_team_id, v.name, m.scheduled_at,
    m.status, m.home_score, m.away_score, m.round, g.name,
    to_char(m.scheduled_at at time zone o.timezone, 'YYYY-MM-DD'),
    to_char(m.scheduled_at at time zone o.timezone, 'HH24:MI'),
    s.id, s.round,
    case when s.id is not null then
      (select max(x.round) from public.playoff_series x where x.division_id = m.division_id) end,
    s.is_third_place, m.series_game
  from public.organizations o
  join public.matches m on m.organization_id = o.id
  left join public.venues v on v.id = m.venue_id
  left join public.groups g on g.id = m.group_id
  left join public.playoff_series s on s.id = m.playoff_series_id
  where o.slug = league_slug
  order by m.scheduled_at nulls last, m.round, s.round, s.position, m.series_game, m.id
$$;

drop function public.public_standings(text);
create function public.public_standings(league_slug text)
returns table (division_id uuid, group_name text, team_id uuid, "position" int,
  played int, wins int, losses int, points_for int, points_against int, table_points int,
  forfeits int, tiebreaker text, tied boolean)
language sql stable security definer set search_path = '' as $$
  select s.division_id, g.name, s.team_id, s.position, s.played, s.wins, s.losses,
    s.points_for, s.points_against, s.table_points, s.forfeits, s.tiebreaker::text, s.tied
  from public.organizations o
  join public.standings s on s.organization_id = o.id
  left join public.groups g on g.id = s.group_id
  where o.slug = league_slug
  order by s.division_id, g.name, s.position, s.team_id
$$;

revoke all on function public.public_matches(text), public.public_standings(text) from public;
grant execute on function public.public_matches(text), public.public_standings(text)
  to anon, authenticated;
