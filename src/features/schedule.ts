// Pure calendar logic: who plays whom, when and where. The database validates and
// saves the result. Dates are 'YYYY-MM-DD' and times 'HH:MM', in the league's zone.

export interface Pairing {
  home: string;
  away: string;
}

export interface PlannedMatch extends Pairing {
  round: number;
  venue: string | null;
  date: string;
  time: string;
}

/** Every pair once, one match per team per round (Berger tables). */
export function roundRobin(teams: string[], legs: 1 | 2 = 1): Pairing[][] {
  if (teams.length < 2) return [];
  // With an odd count, whoever meets the empty seat rests that round.
  const seats: (string | null)[] = teams.length % 2 ? [null, ...teams] : [...teams];
  const fixed = seats.length % 2 ? null : seats[0]!;
  const circle = seats.slice(1);
  const length = circle.length;
  const at = (index: number) => circle[((index % length) + length) % length]!;

  const first: Pairing[][] = [];
  for (let round = 0; round < length; round++) {
    const matches: Pairing[] = [];
    if (fixed !== null) {
      matches.push(
        round % 2 === 0 ? { home: fixed, away: at(round)! } : { home: at(round)!, away: fixed },
      );
    }
    for (let k = 1; k <= (length - 1) / 2; k++) {
      // Alternating by distance gives every team the same number of home games.
      const [a, b] = [at(round + k)!, at(round - k)!];
      matches.push(k % 2 === 1 ? { home: a, away: b } : { home: b, away: a });
    }
    first.push(matches);
  }
  if (legs === 1) return first;
  return [...first, ...first.map((round) => round.map(({ home, away }) => ({ home: away, away: home })))];
}

/** One round robin per group, sharing the round numbers. */
export function groupedRounds(groups: string[][], legs: 1 | 2): Pairing[][] {
  const rounds: Pairing[][] = [];
  for (const group of groups) {
    roundRobin(group, legs).forEach((matches, index) => {
      (rounds[index] ??= []).push(...matches);
    });
  }
  return rounds;
}

/** What is left to play after `existing`, packed so no team repeats within a round. */
export function missingRounds(groups: string[][], legs: 1 | 2, existing: Pairing[]): Pairing[][] {
  const key = ({ home, away }: Pairing) => [home, away].sort().join(' ');
  const played = new Map<string, number>();
  for (const match of existing) played.set(key(match), (played.get(key(match)) ?? 0) + 1);

  const rounds: Pairing[][] = [];
  for (const match of groupedRounds(groups, legs).flat()) {
    const count = played.get(key(match)) ?? 0;
    if (count > 0) {
      played.set(key(match), count - 1);
      continue;
    }
    const free = rounds.find((round) =>
      round.every((m) => ![m.home, m.away].some((team) => team === match.home || team === match.away)),
    );
    if (free) free.push(match);
    else rounds.push([match]);
  }
  return rounds;
}

// Dates ------------------------------------------------------------------------

const DAY = 86_400_000;
const toDay = (date: string) => Date.parse(`${date}T00:00:00Z`);
const fromDay = (value: number) => new Date(value).toISOString().slice(0, 10);
export const weekdayOf = (date: string) => new Date(toDay(date)).getUTCDay();

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
/** Matches are assumed to take about an hour. */
export const overlaps = (a: string, b: string) => Math.abs(minutes(a) - minutes(b)) < 60;

export const isTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

export interface Slot {
  venue: string | null;
  date: string;
  time: string;
}

export interface Calendar {
  startDate: string;
  /** 0 = Sunday. */
  weekdays: number[];
  times: string[];
  venues: string[];
  /** Slots already taken by other divisions of the league. */
  busy: Slot[];
}

/** Puts each round on the next playing day; what does not fit moves to the following one. */
export function assignSlots(rounds: Pairing[][], calendar: Calendar, firstRound = 1): PlannedMatch[] {
  const times = [...calendar.times].sort();
  const venues: (string | null)[] = calendar.venues.length ? calendar.venues : [null];
  if (times.length === 0 || calendar.weekdays.length === 0) return [];

  const planned: PlannedMatch[] = [];
  let day = toDay(calendar.startDate);
  const last = day + 1000 * DAY;

  for (const [index, round] of rounds.entries()) {
    const pending = [...round];
    while (pending.length > 0) {
      if (day > last) throw new Error('no free slots');
      const date = fromDay(day);
      if (calendar.weekdays.includes(weekdayOf(date))) {
        for (const time of times) {
          for (const venue of venues) {
            if (pending.length === 0) break;
            const taken =
              venue !== null &&
              calendar.busy.some(
                (slot) => slot.venue === venue && slot.date === date && overlaps(slot.time, time),
              );
            if (!taken) planned.push({ ...pending.shift()!, round: firstRound + index, venue, date, time });
          }
        }
      }
      day += DAY;
    }
  }
  return planned;
}

// Manual edits -----------------------------------------------------------------

export interface Booking {
  match_id: string;
  home_team_id: string;
  away_team_id: string;
  venue_id: string | null;
  local_date: string | null;
  local_time: string | null;
  scorer_user_id: string | null;
}

export type Conflict = 'venue' | 'team' | 'scorer';

/** Warnings only: the organizer may have a reason. */
export function conflicts(match: Booking, others: Booking[]): Conflict[] {
  const found = new Set<Conflict>();
  for (const other of others) {
    if (other.match_id === match.match_id || !match.local_date) continue;
    if (other.local_date !== match.local_date) continue;
    const teams = [other.home_team_id, other.away_team_id];
    if (teams.includes(match.home_team_id) || teams.includes(match.away_team_id)) found.add('team');
    if (!match.local_time || !other.local_time || !overlaps(match.local_time, other.local_time)) continue;
    if (match.venue_id && other.venue_id === match.venue_id) found.add('venue');
    if (match.scorer_user_id && other.scorer_user_id === match.scorer_user_id) found.add('scorer');
  }
  return [...found];
}
