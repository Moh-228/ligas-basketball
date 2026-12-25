export type Role = 'organizer' | 'scorer';
export type CompetitionKind = 'league' | 'tournament';
export type Modality = '3x3' | '5x5';
export type Branch = 'men' | 'women' | 'mixed';
export type DivisionFormat = 'round_robin' | 'groups_playoffs' | 'single_elimination';

export interface League {
  organization_id: string;
  name: string;
  slug: string;
  role: Role;
  writable: boolean;
}

export interface PendingInvitation {
  invitation_id: string;
  league_name: string;
  expires_at: string;
}

export interface Subscription {
  status: 'trial' | 'active' | 'grace' | 'expired' | 'cancelled';
  trial_ends_at: string | null;
  current_period_end: string | null;
  grace_ends_at: string | null;
}

export interface CompetitionRules {
  periods: number;
  period_minutes: number;
  personal_foul_limit?: number;
  target_score?: number;
  forfeit_score: [number, number];
  [key: string]: unknown;
}

export interface Competition {
  id: string;
  organization_id: string;
  name: string;
  kind: CompetitionKind;
  modality: Modality;
  rules: CompetitionRules;
}

export interface Category {
  id: string;
  name: string;
}

export interface Division {
  id: string;
  organization_id: string;
  competition_id: string;
  branch: Branch;
  format: DivisionFormat;
  abbreviate_player_names: boolean;
  categories: { name: string };
}

export interface Team {
  id: string;
  organization_id: string;
  division_id: string;
  name: string;
}

export interface Player {
  id: string;
  first_name: string;
  last_name: string;
  photo_path: string | null;
}

export interface RosterEntry {
  id: string;
  jersey_number: string;
  players: Player;
}

export interface Member {
  user_id: string;
  role: Role;
  status: 'active' | 'revoked';
  profiles: { display_name: string } | null;
}

export interface Invitation {
  id: string;
  email: string | null;
  expires_at: string;
}

export interface Venue {
  id: string;
  name: string;
}

export interface GroupTeam {
  team_id: string;
  groups: { name: string };
}

export type MatchStatus = 'scheduled' | 'in_progress' | 'finished' | 'forfeit';

export interface Match {
  match_id: string;
  organization_id: string;
  division_id: string;
  league_name: string;
  competition_name: string;
  modality: Modality;
  category_name: string;
  branch: Branch;
  round: number | null;
  group_name: string | null;
  home_team_id: string;
  home_name: string;
  away_team_id: string;
  away_name: string;
  venue_id: string | null;
  venue_name: string | null;
  local_date: string | null;
  local_time: string | null;
  scorer_user_id: string | null;
  scorer_name: string | null;
  status: MatchStatus;
  home_score: number | null;
  away_score: number | null;
  forfeit_home: boolean;
  forfeit_away: boolean;
}

export interface SheetPlayer {
  team_id: string;
  player_id: string;
  jersey: string;
  name: string;
}

export interface Sheet {
  match_id: string;
  status: MatchStatus;
  revision: number;
  writable: boolean;
  organizer: boolean;
  modality: Modality;
  rules: import('./scoresheet').SheetRules;
  home: { id: string; name: string };
  away: { id: string; name: string };
  players: SheetPlayer[];
  attendance: string[];
  events: import('./scoresheet').SheetEvent[];
}

export interface SheetClaim {
  mine: boolean;
  can_take_over: boolean;
  holder: string | null;
  last_sync_at: string | null;
}

export interface DeletionPreview {
  organization_id: string;
  name: string;
  teams: number;
  matches: number;
  scorers: number;
}

/** What one phone sent that does not count yet. */
export interface HeldVersion {
  device_id: string;
  holder: string | null;
  captures: number;
  /** The score if this phone's version replaced the official one. */
  home_score: number;
  away_score: number;
}

export type Tiebreaker = 'head_to_head' | 'point_diff' | 'points_for';

export interface StandingRow {
  team_id: string;
  name: string;
  group_name: string | null;
  position: number;
  played: number;
  wins: number;
  losses: number;
  forfeits: number;
  points_for: number;
  points_against: number;
  table_points: number;
  /** What placed it against the teams level on points. */
  tiebreaker: Tiebreaker | 'manual' | null;
  /** Still level after every criterion. */
  tied: boolean;
}

export interface Standings {
  modality: Modality;
  format: DivisionFormat;
  tiebreakers: Tiebreaker[];
  can_edit: boolean;
  excluded_matches: number;
  ungrouped_teams: number;
  rows: StandingRow[];
}

export type LeaderCategory = 'points_average' | 'points' | 'made_3' | 'made_2' | 'made_1';

/** Totals of one player in a division. Null means never known, which is not zero. */
export interface PlayerStats {
  player_id: string;
  team_id: string;
  team_name: string;
  jersey: string;
  name: string;
  games: number;
  points: number | null;
  points_games: number;
  points_average: number | null;
  made_1: number | null;
  made_1_games: number;
  made_1_average: number | null;
  made_2: number | null;
  made_2_games: number;
  made_2_average: number | null;
  made_3: number | null;
  made_3_games: number;
  made_3_average: number | null;
  fouls: number | null;
  fouls_games: number;
  fouls_average: number | null;
}

export interface Leader {
  category: LeaderCategory;
  position: number;
  player_id: string;
  value: number;
  games: number;
  /** Games where that number is known. */
  known_games: number;
}

export interface DivisionStats {
  modality: Modality;
  players: PlayerStats[];
  leaders: Leader[];
}
