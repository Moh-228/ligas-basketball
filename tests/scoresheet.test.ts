import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  activeEvents,
  alerts,
  isDoubleTap,
  isOut,
  lastUndoable,
  playerLine,
  teamFouls,
  teamScore,
  teamsWithoutPlayers,
  timeouts,
  type SheetEvent,
} from '../src/features/scoresheet.ts';
import { createQueue, type SyncResult } from '../src/lib/eventQueue.ts';

let next = 0;
const basket = (team: string, points: number, extra: Partial<SheetEvent> = {}): SheetEvent => ({
  id: `e${++next}`, kind: 'score', team_id: team, points, period: 1, ...extra,
});
const foul = (team: string, extra: Partial<SheetEvent> = {}): SheetEvent => ({
  id: `e${++next}`, kind: 'foul', team_id: team, period: 1, ...extra,
});
const undo = (target: SheetEvent): SheetEvent => ({
  id: `e${++next}`, kind: 'void', voided_event_id: target.id,
});

const five = { periods: 4, personal_foul_limit: 5 };
const three = { periods: 1, target_score: 21, overtime_target: 2, team_foul_warnings: [7, 10] };

describe('score', () => {
  test('undone captures do not count, and undo goes back one by one', () => {
    const first = basket('a', 3, { player_id: 'p' });
    const second = basket('a', 2, { player_id: 'p' });
    let events = [first, second, foul('a', { player_id: 'p' })];
    assert.deepEqual(playerLine(events, 'p'), { points: 5, fouls: 1 });
    events = [...events, undo(lastUndoable(events)!)];
    events = [...events, undo(lastUndoable(events)!)];
    events = [...events, undo(second)];
    assert.equal(teamScore(events, 'a'), 3);
    assert.deepEqual(activeEvents(events), [first]);
  });

  test('team fouls: per period in 5x5, per game in 3x3', () => {
    const events = [foul('a'), foul('a', { period: 4 }), foul('a', { period: 5 })];
    assert.equal(teamFouls(events, 'a', 1, '5x5', five), 1);
    // Overtime continues the fourth period.
    assert.equal(teamFouls(events, 'a', 5, '5x5', five), 2);
    assert.equal(teamFouls(events, 'a', 1, '3x3', three), 3);
  });

  const by = (...types: ('P' | 'T' | 'U' | 'D')[]) =>
    types.map((foul_type) => foul('a', { player_id: 'p', foul_type }));

  test('fouled out and disqualified', () => {
    assert.ok(isOut(by('P', 'P', 'P', 'P', 'P'), 'p', '5x5', five));
    assert.ok(!isOut(by('P', 'P', 'T'), 'p', '5x5', five));
    assert.ok(isOut(by('T', 'U'), 'p', '5x5', five));
    assert.ok(isOut(by('D'), 'p', '5x5', five));
    // 3x3 has no personal limit and only two unsportsmanlike fouls count.
    assert.ok(!isOut(by('P', 'P', 'P', 'P', 'P', 'T', 'U'), 'p', '3x3', three));
    assert.ok(isOut(by('U', 'U'), 'p', '3x3', three));
  });

  test('3x3 counts unsportsmanlike twice; coach fouls are not team fouls', () => {
    const events = [...by('U', 'D', 'T'), foul('a', { foul_type: 'C' })];
    assert.equal(teamFouls(events, 'a', 1, '3x3', three), 5);
    assert.equal(teamFouls(events, 'a', 1, '5x5', five), 3);
  });

  test('time-outs per half, per overtime and per 3x3 game', () => {
    const at = (period: number): SheetEvent => ({
      id: `e${++next}`, kind: 'timeout', team_id: 'a', period,
    });
    const events = [at(1), at(2), at(4)];
    assert.deepEqual(timeouts(events, 'a', 2, '5x5', five), { used: 2, limit: 2 });
    assert.deepEqual(timeouts(events, 'a', 3, '5x5', five), { used: 1, limit: 3 });
    assert.deepEqual(timeouts(events, 'a', 5, '5x5', five), { used: 0, limit: 1 });
    assert.deepEqual(timeouts(events, 'a', 1, '3x3', three), { used: 3, limit: 1 });
  });
});

describe('alerts', () => {
  const kinds = (events: SheetEvent[], period = 1) =>
    alerts(events, ['a', 'b'], period, '3x3', three).map((alert) => alert.kind);

  test('3x3: 21 points, overtime to two and team fouls', () => {
    assert.deepEqual(kinds([basket('a', 2)]), []);
    assert.deepEqual(kinds(Array.from({ length: 11 }, () => basket('a', 2))), ['target']);
    const overtime = [basket('a', 2), basket('b', 2), basket('b', 1, { period: 2 })];
    assert.deepEqual(kinds(overtime, 2), []);
    assert.deepEqual(kinds([...overtime, basket('b', 1, { period: 2 })], 2), ['overtime_won']);
    assert.deepEqual(kinds(Array.from({ length: 7 }, () => foul('b'))), ['team_fouls', 'tied']);
  });

  test('a tie is flagged', () => {
    assert.deepEqual(
      alerts([basket('a', 2), basket('b', 2)], ['a', 'b'], 4, '5x5', five),
      [{ kind: 'tied' }],
    );
    assert.deepEqual(alerts([], ['a', 'b'], 1, '5x5', five), []);
  });

  test('a quick second tap is ignored', () => {
    const first = { key: 'p 2', at: 1000 };
    assert.ok(isDoubleTap(first, 'p 2', 1200));
    assert.ok(!isDoubleTap(first, 'p 2', 1700));
    assert.ok(!isDoubleTap(first, 'p 3', 1100));
    assert.ok(!isDoubleTap(undefined, 'p 2', 1100));
  });
});

describe('queue', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => void data.set(key, value),
    };
  };
  const accept = (events: SheetEvent[]): SyncResult => ({
    applied: events.map((e) => e.id), held: [], rejected: [],
  });

  test('keeps captures until the server answers, even after reopening', async () => {
    const storage = memory();
    const offline = createQueue('m', storage, () => Promise.reject(new Error('fetch failed')));
    offline.add(basket('a', 2));
    offline.add(basket('a', 3));
    await assert.rejects(offline.flush(), /fetch failed/);
    assert.equal(offline.pending().length, 2);

    const sent: string[] = [];
    const reopened = createQueue('m', storage, async (events) => {
      sent.push(...events.map((e) => e.id));
      return accept(events);
    });
    assert.equal((await reopened.flush()).applied.length, 2);
    assert.equal(sent.length, 2);
    assert.deepEqual(reopened.pending(), []);
  });

  test('one request at a time, including what arrives while sending', async () => {
    let calls = 0;
    let release = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const queue = createQueue('m', memory(), async (events) => {
      calls++;
      if (calls === 1) await gate;
      return accept(events);
    });
    queue.add(basket('a', 2));
    const first = queue.flush();
    queue.add(basket('a', 1));
    const second = queue.flush();
    release();
    assert.equal(first, second);
    assert.equal((await first).applied.length, 2);
    assert.equal(calls, 2);
  });

  test('rejected and held captures leave the queue and are reported', async () => {
    const kept = basket('a', 2);
    const bad = basket('a', 3);
    const queue = createQueue('m', memory(), async () => ({
      applied: [], held: [kept.id], rejected: [{ id: bad.id, message: 'no' }],
    }));
    queue.add(kept);
    queue.add(bad);
    const result = await queue.flush();
    assert.deepEqual([result.held, result.rejected.length, queue.pending()], [[kept.id], 1, []]);
  });
});

test('the teams with nobody registered are named', () => {
  const teams = { home: { id: 'h' }, away: { id: 'a' } };
  assert.deepEqual(teamsWithoutPlayers({ ...teams, players: [] }), [teams.home, teams.away]);
  assert.deepEqual(teamsWithoutPlayers({ ...teams, players: [{ team_id: 'h' }] }), [teams.away]);
  assert.deepEqual(
    teamsWithoutPlayers({ ...teams, players: [{ team_id: 'a' }, { team_id: 'h' }] }),
    [],
  );
});
