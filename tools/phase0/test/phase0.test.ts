import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { compare, outcome } from '../src/compare.ts';
import { parseCsv } from '../src/csv.ts';
import { derive, type RosterRow } from '../src/derive.ts';
import { cost } from '../src/models.ts';
import { Reading } from '../src/schema.ts';

const roster: RosterRow[] = [
  { side: 'A', number: '4', name: 'Uno' },
  { side: 'B', number: '7', name: 'Dos' },
];
const basket = (side: 'A' | 'B', total: number, number: string | null, circled = false) => ({
  side, total, number, circled, confidence: 'high' as const,
});
const reading = (over: Partial<Reading> = {}): Reading => ({
  players: [{ side: 'A', number: '4', name: 'Uno', fouls: ['P', 'U2', '—'], confidence: 'high' }],
  baskets: [basket('A', 3, '4', true), basket('A', 1, '4'), basket('B', 2, '7', true)],
  periods: [], final_a: 3, final_b: 2, team_fouls: [], timeouts: [],
  ...over,
});

describe('derive', () => {
  test('points come from the jumps of the running score', () => {
    const { players, score, issues } = derive(reading(), roster, '3x3');
    assert.deepEqual(players[0], {
      side: 'A', number: '4', name: 'Uno', made_1: 1, made_2: 1, made_3: 0, points: 3, fouls: 2,
    });
    assert.deepEqual([score.A, score.B, issues.length], [3, 2, 0]);
  });

  test('a missed row, an unknown number and a wrong total are reported', () => {
    const codes = derive(
      reading({ baskets: [basket('A', 5, '4'), basket('B', 2, '99')], final_a: 7, final_b: 2 }),
      roster, '5x5',
    ).issues.map((i) => i.code);
    assert.deepEqual(codes, ['gap', 'final', 'unknown_number']);
  });

  test('periods that do not add up are reported', () => {
    const { issues } = derive(
      reading({ periods: [{ period: '1', a: 1, b: 2 }, { period: '2', a: null, b: 0 }] }),
      roster, '5x5',
    );
    assert.ok(issues.some((i) => i.code === 'periods' && i.side === 'A'));
  });
});

describe('compare', () => {
  test('wrong, omitted and invented are told apart', () => {
    assert.deepEqual(
      [outcome('2', 2), outcome('2', 3), outcome('2', null), outcome('?', 1), outcome('?', null)],
      ['correct', 'wrong', 'omitted', 'invented', 'correct'],
    );
  });

  test('empty cells are not compared and points follow the shots', () => {
    const result = derive(reading(), roster, '3x3');
    const row = { side: 'A', number: '4', made_1: '2', made_2: '1', made_3: '0', fouls: '' };
    const scored = compare(result, [row], { final_a: '3', final_b: '' });
    assert.equal(scored.compared, 5);
    assert.deepEqual(scored.differences.map((d) => [d.field, d.expected, d.got]), [
      ['made_1', '2', '1'], ['points', '4', '3'],
    ]);
  });
});

test('csv from Excel, cost and schema', () => {
  assert.deepEqual(parseCsv('﻿a;b\r\n1;2\r\n'), [{ a: '1', b: '2' }]);
  assert.equal(cost('claude-sonnet-5-6', 1_000_000, 100_000), 3);
  assert.ok(!Reading.safeParse({}).success);
});
