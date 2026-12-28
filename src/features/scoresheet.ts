// Pure scoresheet logic. What the phone shows is provisional: the official score
// and stats are computed by the backend from the same events.
import type { Modality } from './types.ts';

/** As written on the FIBA sheet. C and B are the coach's technicals. */
export type FoulType = 'P' | 'T' | 'U' | 'D' | 'C' | 'B';

export const isCoachFoul = (type: FoulType | null | undefined) => type === 'C' || type === 'B';

export interface SheetEvent {
  id: string;
  kind: 'score' | 'foul' | 'timeout' | 'void';
  foul_type?: FoulType | null;
  team_id?: string | null;
  player_id?: string | null;
  points?: number | null;
  period?: number | null;
  voided_event_id?: string | null;
  /** Order in which this phone created it. */
  seq?: number;
  created_at?: string;
}

export interface SheetRules {
  periods: number;
  personal_foul_limit?: number;
  target_score?: number;
  overtime_target?: number;
  team_foul_warnings?: number[];
}

/** Baskets and fouls that nobody undid, in capture order. */
export function activeEvents(events: SheetEvent[]): SheetEvent[] {
  const voided = new Set(events.map((event) => event.voided_event_id).filter(Boolean));
  return events.filter((event) => event.kind !== 'void' && !voided.has(event.id));
}

export const teamScore = (events: SheetEvent[], team: string) =>
  activeEvents(events).reduce(
    (total, event) => total + (event.team_id === team ? (event.points ?? 0) : 0),
    0,
  );

export function playerLine(events: SheetEvent[], player: string) {
  const own = activeEvents(events).filter((event) => event.player_id === player);
  return {
    points: own.reduce((total, event) => total + (event.points ?? 0), 0),
    fouls: own.filter((event) => event.kind === 'foul').length,
  };
}

const half = (period: number, rules: SheetRules) => (period <= rules.periods / 2 ? 1 : 2);

/**
 * 5x5 counts team fouls per period (overtimes continue the last one); 3x3 per game,
 * where unsportsmanlike and disqualifying fouls count twice.
 */
export function teamFouls(
  events: SheetEvent[],
  team: string,
  period: number,
  modality: Modality,
  rules: SheetRules,
) {
  const counted = (other: number) =>
    modality === '3x3' || Math.min(other, rules.periods) === Math.min(period, rules.periods);
  return activeEvents(events)
    .filter(
      (event) =>
        event.kind === 'foul' &&
        event.team_id === team &&
        !isCoachFoul(event.foul_type) &&
        counted(event.period ?? 1),
    )
    .reduce(
      (total, event) =>
        total + (modality === '3x3' && (event.foul_type === 'U' || event.foul_type === 'D') ? 2 : 1),
      0,
    );
}

/** Fouled out or disqualified. */
export function isOut(
  events: SheetEvent[],
  player: string,
  modality: Modality,
  rules: SheetRules,
) {
  const types = activeEvents(events)
    .filter((event) => event.kind === 'foul' && event.player_id === player)
    .map((event) => event.foul_type ?? 'P');
  const of = (type: FoulType) => types.filter((other) => other === type).length;
  if (of('D') > 0) return true;
  if (modality === '3x3') return of('U') >= 2;
  return of('T') + of('U') >= 2 || types.length >= (rules.personal_foul_limit ?? Infinity);
}

/** 3x3: one per game. 5x5: two in the first half, three in the second, one per overtime. */
export function timeouts(
  events: SheetEvent[],
  team: string,
  period: number,
  modality: Modality,
  rules: SheetRules,
) {
  const same = (other: number) => {
    if (modality === '3x3') return true;
    if (period > rules.periods) return other === period;
    return other <= rules.periods && half(other, rules) === half(period, rules);
  };
  const used = activeEvents(events).filter(
    (event) => event.kind === 'timeout' && event.team_id === team && same(event.period ?? 1),
  ).length;
  const limit =
    modality === '3x3' || period > rules.periods ? 1 : half(period, rules) === 1 ? 2 : 3;
  return { used, limit };
}

export const isOvertime = (period: number, rules: SheetRules) => period > rules.periods;

export type Alert =
  | { kind: 'target'; team: string }
  | { kind: 'overtime_won'; team: string }
  | { kind: 'team_fouls'; team: string; fouls: number }
  | { kind: 'tied' };

/** Things the scorer should notice. They never block or end the match by themselves. */
export function alerts(
  events: SheetEvent[],
  teams: [string, string],
  period: number,
  modality: Modality,
  rules: SheetRules,
): Alert[] {
  const found: Alert[] = [];
  const active = activeEvents(events);
  for (const team of teams) {
    const fouls = teamFouls(events, team, period, modality, rules);
    // The highest threshold already reached. The 5x5 sheet has four boxes per period.
    const warnings = rules.team_foul_warnings ?? (modality === '5x5' ? [4] : []);
    if (warnings.some((limit) => fouls >= limit)) {
      found.push({ kind: 'team_fouls', team, fouls });
    }
    if (modality === '3x3') {
      if (isOvertime(period, rules)) {
        const extra = active.reduce(
          (total, event) =>
            total +
            (event.team_id === team && isOvertime(event.period ?? 1, rules) ? (event.points ?? 0) : 0),
          0,
        );
        if (rules.overtime_target && extra >= rules.overtime_target) {
          found.push({ kind: 'overtime_won', team });
        }
      } else if (rules.target_score && teamScore(events, team) >= rules.target_score) {
        found.push({ kind: 'target', team });
      }
    }
  }
  const [home, away] = teams.map((team) => teamScore(events, team));
  if (active.length > 0 && home === away) found.push({ kind: 'tied' });
  return found;
}

/** What "undo" would remove: the latest capture still standing. */
export const lastUndoable = (events: SheetEvent[]) => activeEvents(events).at(-1);

/** A second identical tap within this time is taken as an accident. */
export const DOUBLE_TAP_MS = 500;

export function isDoubleTap(
  previous: { key: string; at: number } | undefined,
  key: string,
  at: number,
) {
  return previous?.key === key && at - previous.at < DOUBLE_TAP_MS;
}

/** Teams of the match that still have nobody registered. */
export function teamsWithoutPlayers<T extends { id: string }>(sheet: {
  home: T;
  away: T;
  players: { team_id: string }[];
}): T[] {
  return [sheet.home, sheet.away].filter(
    (team) => !sheet.players.some((player) => player.team_id === team.id),
  );
}
