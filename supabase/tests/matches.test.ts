// Schedule, match editing and no-shows.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids, type Run } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});
after(() => db.close());

const id = (prefix: string, n = 0) =>
  `${prefix}000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const divisionA = id('a3');
const team = (n: number) => `a6000000-0000-0000-0000-00000000000${n}`;
const venueA = id('a4');

const item = (home: number, away: number, time = '18:00', round = 1) => ({
  round,
  home: team(home),
  away: team(away),
  venue: venueA,
  date: '2027-03-06',
  time,
});
const saveSchedule = (items: object[], replace = false, division = divisionA) =>
  `select public.save_schedule('${division}', '${JSON.stringify(items)}', ${replace}) as n`;
const saveMatch = (match: string | null, home = 2, away = 4, scorer: string | null = null) =>
  `select public.save_match('${divisionA}', ${match ? `'${match}'` : 'null'}, 2, '${team(home)}',
     '${team(away)}', null, '2027-03-13', '10:30', ${scorer ? `'${scorer}'` : 'null'}) as id`;
const forfeit = (match: string, home: boolean, away: boolean) =>
  `select public.forfeit_match('${match}', ${home}, ${away})`;
const list = (args = '') => `select * from public.match_list(${args})`;

const clearMatches = `delete from public.matches where division_id = '${divisionA}'`;
const expire = `update public.subscriptions set status = 'expired' where organization_id = '${ids.orgA}'`;

async function rows(run: Run, sql: string) {
  return (await run(sql)).rows as Record<string, unknown>[];
}

describe('schedule', () => {
  test('saves in the league time zone and assigns the group', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(saveSchedule([item(1, 2), item(3, 4, '19:00')]));
      const saved = await rows(run, list(`division => '${divisionA}'`));
      assert.deepEqual(
        saved.map((m) => [m.local_date, m.local_time, m.group_name, m.status]),
        [
          ['2027-03-06', '18:00', 'A', 'scheduled'],
          ['2027-03-06', '19:00', 'A', 'scheduled'],
        ],
      );
      // Mexico City is UTC-6.
      const utc = await rows(
        run,
        `select to_char(min(scheduled_at) at time zone 'UTC', 'HH24:MI') as t from public.matches`,
      );
      assert.equal(utc[0]!.t, '00:00');
    }, clearMatches);
  });

  test('is all or nothing', async () => {
    await as(db, ids.organizerA, async (run) => {
      // The second match points to a team of the other league.
      await assert.rejects(
        run(saveSchedule([item(1, 2), { ...item(3, 4), away: 'b6000000-0000-0000-0000-000000000001' }])),
        /foreign key/,
      );
    }, clearMatches);
    assert.equal((await db.query('select 1 from public.matches')).rows.length, 6);
  });

  test('cannot be saved twice', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(saveSchedule([item(1, 2)]));
      await assert.rejects(run(saveSchedule([item(1, 2)])), /already saved/);
    }, clearMatches);
  });

  test('cannot be replaced once a match started', async () => {
    await as(db, ids.organizerA, (run) =>
      assert.rejects(run(saveSchedule([item(1, 2)], true)), /already started/),
    );
  });

  test('can be replaced while nothing was captured', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(saveSchedule([item(1, 2)]));
      await run(saveSchedule([item(2, 1)], true));
      assert.equal((await rows(run, list(`division => '${divisionA}'`))).length, 1);
    }, clearMatches);
  });

  test('a round moves to another day keeping the times', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(saveSchedule([item(1, 2), item(3, 4, '19:00')]));
      await run(`select public.move_round('${divisionA}', 1, '2027-03-20')`);
      assert.deepEqual(
        (await rows(run, list(`division => '${divisionA}'`))).map((m) => [m.local_date, m.local_time]),
        [['2027-03-20', '18:00'], ['2027-03-20', '19:00']],
      );
    }, clearMatches);
  });

  test('a round split over two days keeps the gap when moved', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(saveSchedule([item(1, 2), { ...item(3, 4), date: '2027-03-13' }]));
      await run(`select public.move_round('${divisionA}', 1, '2027-04-03')`);
      assert.deepEqual(
        (await rows(run, list(`division => '${divisionA}'`))).map((m) => m.local_date),
        ['2027-04-03', '2027-04-10'],
      );
    }, clearMatches);
  });

  test('groups can only change without a schedule', async () => {
    const groups = `select public.save_groups('${divisionA}',
      '${JSON.stringify([[team(1), team(2)], [team(3), team(4)]])}')`;
    await as(db, ids.organizerA, (run) => assert.rejects(run(groups), /delete the schedule/));
    await as(db, ids.organizerA, async (run) => {
      await run(groups);
      await run(saveSchedule([item(1, 2), item(1, 3)]));
      const saved = await rows(run, list(`division => '${divisionA}'`));
      assert.deepEqual(saved.map((m) => m.group_name).sort(), ['A', null]);
    }, `${clearMatches}; delete from public.standings where division_id = '${divisionA}'`);
  });
});

describe('matches', () => {
  test('the organizer creates, edits and deletes a pending match', async () => {
    await as(db, ids.organizerA, async (run) => {
      const match = (await rows(run, saveMatch(null)))[0]!.id as string;
      await run(saveMatch(match, 4, 2, ids.scorer));
      const [saved] = await rows(run, list(`match => '${match}'`));
      assert.equal(saved!.home_team_id, team(4));
      assert.equal(saved!.scorer_user_id, ids.scorer);
      assert.equal(saved!.local_time, '10:30');
      assert.equal((await run(`delete from public.matches where id = '${match}'`)).affectedRows, 1);
    });
  });

  test('a match with captures keeps its teams and cannot be deleted', async () => {
    await as(db, ids.organizerA, async (run) => {
      const result = await run(`delete from public.matches where id = '${ids.matchDoneA}'`);
      assert.equal(result.affectedRows, 0);
      await assert.rejects(run(saveMatch(ids.matchDoneA)), /already started/);
    });
  });

  test('nobody types a status or a score directly', async () => {
    for (const change of [`away_score = 99`, `status = 'finished'`]) {
      await as(db, ids.organizerA, (run) =>
        assert.rejects(
          run(`update public.matches set ${change} where id = '${ids.matchNextA}'`),
          /permission denied/,
        ),
      );
    }
  });

  test('a revoked scorer cannot be assigned', async () => {
    await as(db, ids.organizerA, (run) =>
      assert.rejects(run(saveMatch(null, 2, 4, ids.revokedScorer)), /no access/),
    );
  });

  test('scorers, other leagues and expired leagues cannot plan', async () => {
    for (const [user, setup] of [
      [ids.scorer, undefined],
      [ids.organizerB, undefined],
      [ids.organizerA, expire],
    ] as const) {
      await as(db, user, (run) => assert.rejects(run(saveMatch(null)), /not allowed/), setup);
    }
  });

  test('each user lists only what concerns them', async () => {
    await as(db, ids.scorer, async (run) => {
      // Two assigned matches in each of the two leagues where this scorer works.
      assert.equal((await rows(run, list())).length, 4);
    });
    await as(db, ids.organizerA, async (run) => {
      assert.equal((await rows(run, list())).length, 3);
      assert.equal((await rows(run, list(`org => '${ids.orgB}'`))).length, 0);
    });
    await as(db, ids.revokedScorer, async (run) => {
      assert.equal((await rows(run, list(`org => '${ids.orgA}'`))).length, 0);
    });
    await as(db, null, (run) => assert.rejects(run(list()), /permission denied/));
  });
});

describe('no-show', () => {
  const score = `select status, home_score, away_score from public.matches where id = '${ids.matchNextA}'`;

  for (const [name, home, away, expected] of [
    ['home', true, false, [0, 20]],
    ['away', false, true, [20, 0]],
    ['both', true, true, [0, 0]],
  ] as const) {
    test(`${name}: the score comes from the rules`, async () => {
      await as(db, ids.scorer, async (run) => {
        await run(forfeit(ids.matchNextA, home, away));
        await run(forfeit(ids.matchNextA, home, away));
        const [m] = await rows(run, score);
        assert.deepEqual([m!.status, m!.home_score, m!.away_score], ['forfeit', ...expected]);
      });
    });
  }

  test('only the organizer undoes it', async () => {
    const marked = `update public.matches set status = 'forfeit', forfeit_home = true,
      home_score = 0, away_score = 20 where id = '${ids.matchNextA}'`;
    const cancel = `select public.cancel_forfeit('${ids.matchNextA}')`;
    await as(db, ids.scorer, (run) => assert.rejects(run(cancel), /not allowed/), marked);
    await as(db, ids.organizerA, async (run) => {
      await run(cancel);
      assert.equal((await rows(run, score))[0]!.status, 'scheduled');
    }, marked);
  });

  test('refused for an unassigned scorer, another league or a finished match', async () => {
    for (const [user, match, error] of [
      [ids.scorer, ids.matchFreeA, /not allowed/],
      [ids.organizerB, ids.matchNextA, /not allowed/],
      [ids.organizerA, ids.matchDoneA, /already started/],
    ] as const) {
      await as(db, user, (run) => assert.rejects(run(forfeit(match, true, false)), error));
    }
  });
});
