// Scores a reading against what a person captured by hand.
import type { derive, Issue } from './derive.ts';
import type { Side } from './schema.ts';

export type Outcome = 'correct' | 'wrong' | 'omitted' | 'invented';

export interface Difference {
  side: Side;
  number: string;
  field: string;
  expected: string;
  got: string;
  outcome: Outcome;
  /** A check or a low confidence would have sent a person to look here. */
  flagged: boolean;
}

/** '?' in the captured file means nobody can read it, so the answer should be null. */
export function outcome(expected: string, got: number | null): Outcome {
  if (expected === '?') return got === null ? 'correct' : 'invented';
  if (got === null) return 'omitted';
  return Number(expected) === got ? 'correct' : 'wrong';
}

const flaggedBy = (issues: Issue[], side: Side, number: string) =>
  issues.some(
    (issue) =>
      (issue.side === side || issue.side === null) &&
      (issue.number === undefined || issue.number === number),
  );

type Row = Record<string, string>;
const fields = ['made_1', 'made_2', 'made_3', 'points', 'fouls'] as const;

export function compare(
  result: ReturnType<typeof derive>,
  players: Row[],
  sheet: Row | undefined,
) {
  const differences: Difference[] = [];
  const counts: Record<Outcome, number> = { correct: 0, wrong: 0, omitted: 0, invented: 0 };

  const check = (side: Side, number: string, field: string, expected: string, got: number | null) => {
    if (expected === '') return; // not captured
    const found = outcome(expected, got);
    counts[found] += 1;
    if (found === 'correct') return;
    differences.push({
      side,
      number,
      field,
      expected,
      got: got === null ? 'null' : String(got),
      outcome: found,
      flagged: flaggedBy(result.issues, side, number),
    });
  };

  for (const row of players) {
    const side = row.side as Side;
    const player = result.players.find((p) => p.side === side && p.number === row.number);
    const shots = [row.made_1, row.made_2, row.made_3];
    // The points follow from the shots when all three were captured.
    const points = shots.every((v) => v !== undefined && /^\d+$/.test(v))
      ? String(Number(row.made_1) + 2 * Number(row.made_2) + 3 * Number(row.made_3))
      : '';
    for (const field of fields) {
      const expected = field === 'points' ? points : (row[field] ?? '');
      check(side, row.number!, field, expected, player ? player[field] : null);
    }
  }
  if (sheet) {
    check('A', '', 'final', sheet.final_a ?? '', result.score.A);
    check('B', '', 'final', sheet.final_b ?? '', result.score.B);
  }
  const compared = counts.correct + counts.wrong + counts.omitted + counts.invented;
  return { differences, counts, compared };
}
