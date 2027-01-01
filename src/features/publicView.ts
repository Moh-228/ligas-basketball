// What someone without an account sees, put together from the public rows.
import type {
  Branch,
  DivisionFormat,
  LeaderCategory,
  MatchStatus,
  Modality,
  PlayoffSeries,
  Playoffs,
} from './types';

export interface PublicDivision {
  division_id: string;
  competition: string;
  modality: Modality;
  category: string;
  branch: Branch;
  format: DivisionFormat;
}

export interface DirectoryLeague {
  slug: string;
  name: string;
  divisions: number;
}

export interface PublicMatchPlayer {
  player_id: string;
  jersey: string;
  name: string;
  points: number | null;
  made_1: number | null;
  made_2: number | null;
  made_3: number | null;
  fouls: number | null;
}

/** One match in detail. Players are listed once it is finished. */
export interface PublicMatchDetail {
  competition: string;
  category: string;
  branch: Branch;
  modality: Modality;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
  venue: string | null;
  local_date: string | null;
  local_time: string | null;
  /** Empty when unknown, or when they no longer add up to the score. */
  periods: { period: number; home: number; away: number }[];
  /** Home first. */
  teams: { team_id: string; name: string; players: PublicMatchPlayer[] }[];
}

export interface PublicTeam {
  team_id: string;
  division_id: string;
  name: string;
}

export interface PublicPlayer {
  player_id: string;
  jersey_number: string;
  player_name: string;
}

export interface PublicMatch {
  match_id: string;
  home_team_id: string;
  away_team_id: string;
  venue: string | null;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
  round: number | null;
  group_name: string | null;
  local_date: string | null;
  local_time: string | null;
  series_id: string | null;
  series_round: number | null;
  series_rounds: number | null;
  third_place: boolean | null;
  series_game: number | null;
}

export interface PublicSeries {
  series_id: string;
  round: number;
  position: number;
  is_third_place: boolean;
  home_seed: number | null;
  away_seed: number | null;
  home_team_id: string | null;
  away_team_id: string | null;
  winner_team_id: string | null;
}

export interface PublicLeader {
  category: LeaderCategory;
  position: number;
  team_id: string;
  player_name: string;
  value: number;
  games: number;
}

/** The public rows in the shape the bracket view draws, or null without playoffs. */
export function publicBracket(
  rows: PublicSeries[],
  matches: PublicMatch[],
  teams: Map<string, string>,
): Playoffs['bracket'] {
  const main = rows.filter((row) => !row.is_third_place);
  if (main.length === 0) return null;
  const name = (id: string | null) => (id ? (teams.get(id) ?? '') : null);

  const seeds = new Map<number, string>();
  for (const row of rows) {
    if (row.home_seed && row.home_team_id) seeds.set(row.home_seed, row.home_team_id);
    if (row.away_seed && row.away_team_id) seeds.set(row.away_seed, row.away_team_id);
  }

  const series: PlayoffSeries[] = [...rows]
    .sort((a, b) => a.round - b.round || a.position - b.position)
    .map((row) => ({
      id: row.series_id,
      round: row.round,
      position: row.position,
      is_third_place: row.is_third_place,
      home_team_id: row.home_team_id,
      home_seed: row.home_seed,
      home_name: name(row.home_team_id),
      away_team_id: row.away_team_id,
      away_seed: row.away_seed,
      away_name: name(row.away_team_id),
      winner_team_id: row.winner_team_id,
      decided: false,
      needs_review: false,
      can_decide: false,
      matches: matches
        .filter((match) => match.series_id === row.series_id)
        .sort((a, b) => a.series_game! - b.series_game!)
        .map((match) => ({
          match_id: match.match_id,
          game: match.series_game!,
          status: match.status,
          home_name: name(match.home_team_id)!,
          away_name: name(match.away_team_id)!,
          home_score: match.home_score,
          away_score: match.away_score,
          local_date: match.local_date,
          local_time: match.local_time,
        })),
    }));

  return {
    method: 'standings',
    size: 2 ** Math.max(...main.map((row) => row.round)),
    started: true,
    stale: false,
    // A best of three starts with two games on the schedule.
    series_length: matches.some((match) => (match.series_game ?? 0) > 1) ? 3 : 1,
    seeds: [...seeds]
      .sort(([a], [b]) => a - b)
      .map(([seed, team]) => ({ seed, team_id: team, name: name(team)! })),
    series,
  };
}

export interface FollowedLeague {
  slug: string;
  name: string;
}

const followLimit = 20;

/** The last league opened goes first. */
export const follow = (list: FollowedLeague[], league: FollowedLeague) =>
  [league, ...list.filter((item) => item.slug !== league.slug)].slice(0, followLimit);

export const unfollow = (list: FollowedLeague[], slug: string) =>
  list.filter((item) => item.slug !== slug);
