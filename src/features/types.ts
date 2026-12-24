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

export interface DeletionPreview {
  organization_id: string;
  name: string;
  teams: number;
  matches: number;
  scorers: number;
}
