// Digital sheet: claim, sync, undo, finish and correct.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids, type Run } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});
after(() => db.close());

// The next match of league A is team 3 against team 4, assigned to the scorer.
const match = ids.matchNextA;
const home = 'a6000000-0000-0000-0000-000000000003';
const away = 'a6000000-0000-0000-0000-000000000004';
const player = (team: number, n: number) =>
  `a6100000-0000-0000-0000-000000000${team}${String(n).padStart(2, '0')}`;
const uuid = (n: number) => `e0000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const phone = uuid(9001);
const otherPhone = uuid(9002);

type Item = Record<string, unknown>;
const basket = (n: number, team: string, who: string | null, points: number): Item => ({
  id: uuid(n), seq: n, kind: 'score', team_id: team, player_id: who, points, period: 1,
});
const foul = (n: number, team: string, who: string): Item => ({
  id: uuid(n), seq: n, kind: 'foul', team_id: team, player_id: who, period: 1,
});
const undo = (n: number, target: number): Item => ({
  id: uuid(n), seq: n, kind: 'void', voided_event_id: uuid(target),
});

const value = async <T>(run: Run, sql: string) => (await run<{ v: T }>(sql)).rows[0]!.v;
const sync = (run: Run, items: Item[], device = phone, id = match) =>
  value<{ applied: string[]; held: string[]; rejected: { message: string }[] }>(
    run,
    `select public.sync_events('${id}', '${device}', '${JSON.stringify(items)}') as v`,
  );
const open = (run: Run, device = phone, takeOver = false) =>
  value<{ mine: boolean; can_take_over: boolean }>(
    run,
    `select public.open_sheet('${match}', '${device}', ${takeOver}) as v`,
  );
const finish = (run: Run, events: number[], device = phone) =>
  run(`select public.finish_match('${match}', '${device}',
    '{${events.map(uuid).join(',')}}'::uuid[])`);
const correct = (run: Run, revision: number, items: Item[], reason = 'error de anotación') =>
  run(`select public.correct_match('${match}', ${revision}, '${JSON.stringify(items)}', '${reason}')`);
const state = async (run: Run) =>
  (await run(`select status, home_score, away_score, revision from public.matches
    where id = '${match}'`)).rows[0] as {
    status: string; home_score: number; away_score: number; revision: number;
  };
const statsOf = async (run: Run, who: string) =>
  (await run(`select made_1, made_2, made_3, points, fouls from public.match_player_stats
    where match_id = '${match}' and player_id = '${who}'`)).rows[0];
const actAs = (run: Run, user: string) =>
  run(`select set_config('request.jwt.claim.sub', '${user}', true)`);

const a = player(3, 1);
const b = player(4, 1);
const game = [basket(1, home, a, 3), basket(2, home, a, 2), basket(3, away, b, 1), foul(4, home, a)];

describe('capture', () => {
  test('the score follows the events and repeating changes nothing', async () => {
    await as(db, ids.scorer, async (run) => {
      await open(run);
      await sync(run, game);
      const again = await sync(run, game);
      assert.equal(again.applied.length, 4);
      const s = await state(run);
      assert.deepEqual([s.status, s.home_score, s.away_score], ['in_progress', 5, 1]);
    });
  });

  test('undoing twice the same basket subtracts once', async () => {
    await as(db, ids.scorer, async (run) => {
      await sync(run, [...game, undo(5, 1), undo(6, 1)]);
      assert.equal((await state(run)).home_score, 2);
    });
  });

  test('a bad event does not block the rest', async () => {
    await as(db, ids.scorer, async (run) => {
      // Team 1 does not play in this match.
      const bad = basket(7, 'a6000000-0000-0000-0000-000000000001', null, 2);
      const result = await sync(run, [bad, basket(8, home, null, 2)]);
      assert.equal(result.applied.length, 1);
      assert.match(result.rejected[0]!.message, /does not play/);
    });
  });

  test('a scorer cannot write events or stats directly', async () => {
    for (const sql of [
      `insert into public.match_events (organization_id, match_id, kind, team_id, points)
       values ('${ids.orgA}', '${match}', 'score', '${home}', 2)`,
      `update public.match_player_stats set points = 99`,
    ]) {
      await as(db, ids.scorer, (run) => assert.rejects(run(sql), /permission denied/));
    }
  });

  const expired = `update public.subscriptions set status = 'expired' where organization_id = '${ids.orgA}'`;
  const revoked = `update public.memberships set status = 'revoked' where user_id = '${ids.scorer}'`;

  test('only who may score can open, read or send', async () => {
    await as(db, ids.organizerB, (run) => assert.rejects(open(run), /not allowed/));
    await as(db, ids.organizerB, (run) => assert.rejects(sync(run, game), /not allowed/));
    await as(db, ids.scorer, (run) => assert.rejects(open(run), /not allowed/), revoked);
    await as(db, ids.scorer, (run) => assert.rejects(open(run), /not allowed/), expired);
    await as(db, ids.scorer, (run) =>
      assert.rejects(run(`select public.get_sheet('${ids.matchFreeA}')`), /not allowed/),
    );
    // Not assigned, and nothing was taken away: not kept either.
    await as(db, ids.scorer, (run) =>
      assert.rejects(sync(run, [basket(1, away, null, 2)], phone, ids.matchFreeA), /not allowed|does not play/),
    );
  });

  test('a revoked scorer or an expired league keeps captures aside', async () => {
    for (const setup of [revoked, expired]) {
      await as(db, ids.scorer, async (run) => {
        const result = await sync(run, game);
        assert.deepEqual([result.applied.length, result.held.length], [0, 4]);
        await actAs(run, ids.organizerA);
        assert.equal((await state(run)).status, 'scheduled');
      }, setup);
    }
  });
});

describe('one phone per match', () => {
  test('a second phone is told, and its events do not count', async () => {
    await as(db, ids.scorer, async (run) => {
      assert.equal((await open(run)).mine, true);
      await sync(run, game);
      const second = await open(run, otherPhone);
      assert.deepEqual([second.mine, second.can_take_over], [false, true]);
      const result = await sync(run, [basket(20, home, a, 3)], otherPhone);
      assert.deepEqual([result.applied.length, result.held.length], [0, 1]);
      assert.equal((await state(run)).home_score, 5);
    });
  });

  test('after taking over, what the old phone had not sent is set aside', async () => {
    await as(db, ids.scorer, async (run) => {
      await open(run);
      await sync(run, game);
      await actAs(run, ids.organizerA);
      assert.equal((await open(run, otherPhone, true)).mine, true);
      await sync(run, [basket(30, home, a, 2)], otherPhone);
      await actAs(run, ids.scorer);
      assert.equal((await open(run)).can_take_over, false);
      const late = await sync(run, [basket(31, home, a, 2)]);
      assert.equal(late.held.length, 1);
      assert.equal((await state(run)).home_score, 7);
    });
  });
});

describe('finishing', () => {
  const attendance = `select public.save_attendance('${match}', '${phone}',
    '{${a},${b},${player(3, 2)}}'::uuid[])`;

  test('computes stats, including who played without scoring', async () => {
    await as(db, ids.scorer, async (run) => {
      await run(attendance);
      await sync(run, game);
      await finish(run, [1, 2, 3, 4]);
      await finish(run, [1, 2, 3, 4]);
      const s = await state(run);
      assert.deepEqual([s.status, s.revision], ['finished', 1]);
      assert.deepEqual(await statsOf(run, a), { made_1: 0, made_2: 1, made_3: 1, points: 5, fouls: 1 });
      assert.deepEqual(await statsOf(run, player(3, 2)), {
        made_1: 0, made_2: 0, made_3: 0, points: 0, fouls: 0,
      });
    });
  });

  test('a doubled undo does not block finishing', async () => {
    await as(db, ids.scorer, async (run) => {
      await sync(run, [...game, undo(5, 1), undo(6, 1)]);
      await finish(run, [1, 2, 3, 4, 5, 6]);
      assert.equal((await state(run)).status, 'finished');
    });
  });

  test('refuses a tie and missing captures', async () => {
    await as(db, ids.scorer, async (run) => {
      await sync(run, [basket(1, home, a, 2), basket(2, away, b, 2)]);
      await assert.rejects(finish(run, [1, 2]), /tied/);
    });
    await as(db, ids.scorer, async (run) => {
      await sync(run, [basket(1, home, a, 2)]);
      await assert.rejects(finish(run, [1, 2]), /not sent/);
    });
  });
});

describe('corrections', () => {
  const played = async (run: Run) => {
    await sync(run, game);
    await finish(run, [1, 2, 3, 4]);
  };

  test('the organizer corrects, stats follow and it is logged', async () => {
    await as(db, ids.organizerA, async (run) => {
      await played(run);
      const change = [undo(40, 1), basket(41, away, b, 2)];
      await correct(run, 1, change);
      await correct(run, 1, change); // a retry
      const s = await state(run);
      assert.deepEqual([s.home_score, s.away_score, s.revision], [2, 3, 2]);
      assert.equal(((await statsOf(run, b)) as { points: number }).points, 3);
      const log = await run(`select new_data ->> 'reason' as reason from public.audit_log
        where action = 'correction'`);
      assert.deepEqual(log.rows, [{ reason: 'error de anotación' }]);
    });
  });

  test('needs a reason, the latest version and no tie', async () => {
    for (const [revision, items, reason, error] of [
      [1, [undo(40, 1)], ' ', /reason/],
      [0, [undo(40, 1)], 'x', /someone else/],
      [1, [basket(42, away, b, 2), basket(43, away, b, 2)], 'x', /tied/],
    ] as const) {
      await as(db, ids.organizerA, async (run) => {
        await played(run);
        await assert.rejects(correct(run, revision, [...items], reason), error);
      });
    }
  });

  test('a scorer cannot correct, and late events are set aside', async () => {
    await as(db, ids.scorer, async (run) => {
      await played(run);
      const late = await sync(run, [basket(50, away, b, 3)]);
      assert.equal(late.held.length, 1);
      await assert.rejects(correct(run, 1, [undo(40, 1)]), /not allowed/);
    });
  });

  test('finished to no-show and back', async () => {
    await as(db, ids.organizerA, async (run) => {
      await played(run);
      await run(`select public.change_to_forfeit('${match}', 1, false, true, 'no eran del equipo')`);
      assert.deepEqual(await state(run), { status: 'forfeit', home_score: 20, away_score: 0, revision: 2 });
      assert.equal(await statsOf(run, a), undefined);
      await run(`select public.cancel_forfeit('${match}')`);
      assert.deepEqual(await state(run), { status: 'in_progress', home_score: 5, away_score: 1, revision: 3 });
    });
  });
});

describe('foul types and time-outs', () => {
  const typed = (n: number, type: string, who: string | null = a): Item => ({
    ...foul(n, home, a), player_id: who, foul_type: type,
  });
  const timeout = (n: number, who: string | null = null): Item => ({
    id: uuid(n), seq: n, kind: 'timeout', team_id: home, player_id: who, period: 1,
  });

  test('are kept and returned with the sheet', async () => {
    await as(db, ids.scorer, async (run) => {
      await open(run);
      const result = await sync(run, [foul(1, home, a), typed(2, 'U'), typed(3, 'C', null), timeout(4)]);
      assert.deepEqual([result.applied.length, result.rejected.length], [4, 0]);
      const events = await value<{ kind: string; foul_type: string | null }[]>(
        run,
        `select public.get_sheet('${match}') -> 'events' as v`,
      );
      assert.deepEqual(events.map((e) => [e.kind, e.foul_type]), [
        ['foul', 'P'], ['foul', 'U'], ['foul', 'C'], ['timeout', null],
      ]);
    });
  });

  test('a coach foul or a time-out cannot name a player', async () => {
    await as(db, ids.scorer, async (run) => {
      await open(run);
      const result = await sync(run, [typed(1, 'B'), timeout(2, a), typed(3, 'X')]);
      assert.equal(result.rejected.length, 3);
    });
  });
});

describe('3x3', () => {
  test('has no 3-point baskets and gets overtime and foul rules', async () => {
    await as(db, ids.organizerB, async (run) => {
      const sheet = await value<{ rules: Record<string, unknown> }>(
        run,
        `select public.get_sheet('b7000000-0000-0000-0000-000000000002') as v`,
      );
      assert.equal(sheet.rules.overtime_target, 2);
      assert.deepEqual(sheet.rules.team_foul_warnings, [7, 10]);
      const result = await sync(
        run,
        [basket(60, 'b6000000-0000-0000-0000-000000000003', null, 3)],
        phone,
        'b7000000-0000-0000-0000-000000000002',
      );
      assert.match(result.rejected[0]!.message, /3x3/);
      const coached = await sync(
        run,
        [{ ...foul(61, 'b6000000-0000-0000-0000-000000000003', a), player_id: null, foul_type: 'C' }],
        phone,
        'b7000000-0000-0000-0000-000000000002',
      );
      assert.match(coached.rejected[0]!.message, /coach/);
    });
  });
});

describe('review of held captures', () => {
  const held = (run: Run) =>
    value<{ device_id: string; captures: number; home_score: number; away_score: number }[]>(
      run,
      `select public.get_held('${match}') as v`,
    );
  const resolve = (run: Run, useIt: boolean, from = otherPhone) =>
    run(`select public.resolve_held('${match}', '${from}', ${useIt}, '${uuid(9003)}')`);
  // Two phones captured the same game without connection; the first to send wins.
  const twoPhones = async (run: Run) => {
    await sync(run, game);
    await sync(run, [basket(70, home, a, 2), basket(71, home, a, 2), undo(72, 70)], otherPhone);
    await actAs(run, ids.organizerA);
  };

  test('shows the score each version would give', async () => {
    await as(db, ids.scorer, async (run) => {
      await twoPhones(run);
      const [other] = await held(run);
      assert.deepEqual(
        [other!.device_id, other!.captures, other!.home_score, other!.away_score],
        [otherPhone, 3, 2, 0],
      );
      assert.equal((await state(run)).home_score, 5);
    });
  });

  test('discarding keeps the official score', async () => {
    await as(db, ids.scorer, async (run) => {
      await twoPhones(run);
      await resolve(run, false);
      await resolve(run, false);
      assert.deepEqual(await held(run), []);
      assert.equal((await state(run)).home_score, 5);
    });
  });

  test('using the other version replaces the captures', async () => {
    await as(db, ids.scorer, async (run) => {
      await twoPhones(run);
      await resolve(run, true);
      const s = await state(run);
      assert.deepEqual([s.status, s.home_score, s.away_score], ['in_progress', 2, 0]);
      assert.deepEqual(await held(run), []);
    });
  });

  test('on a finished match the stats follow, and a tie is refused', async () => {
    await as(db, ids.scorer, async (run) => {
      await sync(run, game);
      await finish(run, [1, 2, 3, 4]);
      await sync(run, [basket(70, away, b, 2)], otherPhone);
      await actAs(run, ids.organizerA);
      await resolve(run, true);
      const s = await state(run);
      assert.deepEqual([s.status, s.home_score, s.away_score, s.revision], ['finished', 0, 2, 2]);
      assert.equal(((await statsOf(run, b)) as { points: number }).points, 2);
    });
    await as(db, ids.scorer, async (run) => {
      await sync(run, game);
      await finish(run, [1, 2, 3, 4]);
      await sync(run, [foul(80, away, b)], otherPhone);
      await actAs(run, ids.organizerA);
      await assert.rejects(resolve(run, true), /tied/);
    });
  });

  test('a scorer neither sees the review nor decides', async () => {
    await as(db, ids.scorer, async (run) => {
      await sync(run, game);
      await sync(run, [basket(70, home, a, 2)], otherPhone);
      await assert.rejects(resolve(run, true), /not allowed/);
    });
    await as(db, ids.scorer, (run) => assert.rejects(held(run), /not allowed/));
  });
});
