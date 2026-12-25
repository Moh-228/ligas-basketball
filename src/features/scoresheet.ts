// Pure scoresheet logic. What the phone shows is provisional: the official score
// and stats are computed by the backend from the same events.
import type { Modality } from './types.ts';

export interface SheetEvent {
  id: string;
  kind: 'score' | 'foul' | 'void';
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

/** 5x5 counts team fouls per period (overtimes continue the last one); 3x3 per game. */
export function teamFouls(
  events: SheetEvent[],
  team: string,
  period: number,
  modality: Modality,
  rules: SheetRules,
) {
  const counted = (other: number) =>
    modality === '3x3' || Math.min(other, rules.periods) === Math.min(period, rules.periods);
  return activeEvents(events).filter(
    (event) => event.kind === 'foul' && event.team_id === team && counted(event.period ?? 1),
  ).length;
}

export const isFouledOut = (fouls: number, modality: Modality, rules: SheetRules) =>
  modality === '5x5' && fouls >= (rules.personal_foul_limit ?? Infinity);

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
      const fouls = teamFouls(events, team, period, modality, rules);
      // The highest threshold already reached.
      const reached = (rules.team_foul_warnings ?? []).filter((limit) => fouls >= limit);
      if (reached.length > 0) found.push({ kind: 'team_fouls', team, fouls });
    }
  }
  const [home, away] = teams.map((team) => teamScore(events, team));
  if (active.length > 0 && home === away) found.push({ kind: 'tied' });
  return found;
}

/** What "undo" would remove: the latest basket or foul still standing. */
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
