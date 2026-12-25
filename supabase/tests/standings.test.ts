// Standings and tiebreakers.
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
const divisionB = id('b3');
const groupA = id('a5');
/** 1 Cóndores, 2 Dragones, 3 Era, 4 Fénix. */
const team = (n: number, league = 'a') => `${league}6000000-0000-0000-0000-00000000000${n}`;
const names = ['Cóndores', 'Dragones', 'Era', 'Fénix'];

/** A division of four named teams in one group and no matches. */
const clean = (league = 'a') => `
  delete from public.matches where division_id = '${id(`${league}3`)}';
  ${names
    .map((name, i) => `update public.teams set name = '${name}' where id = '${team(i + 1, league)}';`)
    .join('\n')}`;

type Result = [home: number, homeScore: number, away: number, awayScore: number];

/** Closed matches, written as the backend would. */
const results = (list: Result[], league = 'a') =>
  list
    .map(
      ([home, hs, away, as_]) => `insert into public.matches
        (organization_id, division_id, group_id, home_team_id, away_team_id, status,
          home_score, away_score)
      values ('${league === 'a' ? ids.orgA : ids.orgB}', '${id(`${league}3`)}', '${id(`${league}5`)}', '${team(home, league)}',
        '${team(away, league)}', 'finished', ${hs}, ${as_});`,
    )
    .join('\n');

const forfeit = (home: number, away: number, homeAbsent: boolean, awayAbsent: boolean) => `
  insert into public.matches (organization_id, division_id, group_id, home_team_id, away_team_id,
    status, forfeit_home, forfeit_away, home_score, away_score)
  values ('${ids.orgA}', '${divisionA}', '${groupA}', '${team(home)}', '${team(away)}', 'forfeit',
    ${homeAbsent}, ${awayAbsent}, ${homeAbsent ? 0 : 20}, ${awayAbsent ? 0 : 20});`;

interface Row {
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
  tiebreaker: string | null;
  tied: boolean;
}
interface Table {
  rows: Row[];
  excluded_matches: number;
  ungrouped_teams: number;
  can_edit: boolean;
}

const read = async (run: Run, division = divisionA) =>
  (await run<{ t: Table }>(`select public.get_standings('${division}') as t`)).rows[0]!.t;
const order = async (run: Run) =>
  (await read(run)).rows.map((r) => [r.name, r.position, r.tiebreaker, r.tied]);
const tieOrder = (teams: number[]) =>
  `select public.set_tie_order('${divisionA}', array[${teams.map((n) => `'${team(n)}'`)}]::uuid[])`;

/** The three-team example of the plan: a circle, and all of them beat Fénix. */
const circle: Result[] = [
  [1, 60, 2, 50],
  [2, 55, 3, 52],
  [3, 70, 1, 66],
  [1, 80, 4, 50],
  [2, 75, 4, 55],
  [3, 62, 4, 50],
];
/** Three teams level on everything, all above Fénix. */
const deadlock: Result[] = [
  [1, 60, 2, 50],
  [2, 60, 3, 50],
  [3, 60, 1, 50],
  [1, 60, 4, 40],
  [2, 60, 4, 40],
  [3, 60, 4, 40],
];

describe('table', () => {
  test('5x5: two points to win, one to lose', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const rows = (await read(run)).rows;
        const first = rows[0];
        const last = rows.find((r) => r.name === 'Fénix');
        assert.deepEqual(
          [first!.name, first!.played, first!.wins, first!.points_for, first!.points_against],
          ['Cóndores', 2, 2, 140, 100],
        );
        assert.equal(first!.table_points, 4);
        assert.deepEqual([last!.name, last!.played, last!.losses, last!.table_points], ['Fénix', 1, 1, 1]);
      },
      clean() + results([[1, 60, 2, 50], [1, 80, 4, 50]]),
    );
  });

  test('3x3: ordered by wins', async () => {
    await as(
      db,
      ids.organizerB,
      async (run) => {
        const rows = (await read(run, divisionB)).rows;
        assert.deepEqual(
          rows.slice(0, 2).map((r) => [r.name, r.wins, r.table_points]),
          [['Dragones', 2, 2], ['Cóndores', 1, 1]],
        );
      },
      clean('b') + results([[2, 21, 1, 15], [2, 21, 3, 10], [1, 21, 3, 4]], 'b'),
    );
  });

  test('teams that have not played are level and not flagged', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const rows = (await read(run)).rows;
        assert.deepEqual(rows.map((r) => [r.position, r.played, r.tied]), Array(4).fill([1, 0, false]));
      },
      clean(),
    );
  });

  test('matches in play and held captures do not count', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        assert.ok((await read(run)).rows.every((r) => r.played === 0));
      },
      `${clean()}
      insert into public.matches (organization_id, division_id, home_team_id, away_team_id, status,
        home_score, away_score)
      values ('${ids.orgA}', '${divisionA}', '${team(1)}', '${team(2)}', 'in_progress', 10, 4);`,
    );
  });
});

describe('tiebreakers', () => {
  test('two teams: head to head goes before point difference', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const rows = (await read(run)).rows;
        assert.deepEqual(
          rows.slice(0, 2).map((r) => [r.name, r.table_points, r.points_for - r.points_against]),
          [['Dragones', 7, 12], ['Cóndores', 7, 30]],
        );
        assert.deepEqual(rows.slice(0, 2).map((r) => r.tiebreaker), ['head_to_head', 'head_to_head']);
      },
      clean() +
        results([
          [2, 68, 1, 64],
          [1, 70, 3, 60],
          [1, 70, 4, 60],
          [1, 64, 3, 50],
          [2, 60, 3, 50],
          [2, 60, 4, 50],
          [4, 62, 2, 50],
        ]),
    );
  });

  test('three teams: difference splits one off and the rest start again', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const rows = (await read(run)).rows;
        assert.deepEqual(
          rows.map((r) => [r.name, r.position, r.table_points, r.points_for, r.points_against, r.tiebreaker]),
          [
            ['Cóndores', 1, 5, 206, 170, 'point_diff'],
            // Era scored more, but Dragones won the match between them.
            ['Dragones', 2, 5, 180, 167, 'head_to_head'],
            ['Era', 3, 5, 184, 171, 'head_to_head'],
            ['Fénix', 4, 3, 155, 217, null],
          ],
        );
      },
      clean() + results(circle),
    );
  });

  test('the organizer changes the order of the criteria', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await run(`update public.divisions set tiebreakers = '{points_for,head_to_head,point_diff}'
          where id = '${divisionA}'`);
        assert.deepEqual(
          (await read(run)).rows.map((r) => r.name),
          ['Cóndores', 'Era', 'Dragones', 'Fénix'],
        );
      },
      clean() + results(circle),
    );
  });

  test('every criterion has to stay in the list', async () => {
    await as(db, ids.organizerA, (run) =>
      assert.rejects(
        run(`update public.divisions set tiebreakers = '{points_for,points_for,points_for}'
          where id = '${divisionA}'`),
        /tiebreakers_complete/,
      ),
    );
  });

  test('head to head is skipped while the meetings are uneven', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        // All 1-1 and not all have met, so the difference goes first. Cóndores and Era
        // stay level on it, and they did play each other.
        assert.deepEqual((await order(run)).slice(0, 3), [
          ['Dragones', 1, 'point_diff', false],
          ['Cóndores', 2, 'head_to_head', false],
          ['Era', 3, 'head_to_head', false],
        ]);
      },
      clean() + results([[1, 52, 3, 50], [4, 52, 1, 50], [2, 70, 4, 50], [3, 52, 2, 50]]),
    );
  });
});

describe('a tie no criterion breaks', () => {
  const setup = clean() + results(deadlock);

  test('shares the place, in alphabetical order', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        assert.deepEqual(await order(run), [
          ['Cóndores', 1, null, true],
          ['Dragones', 1, null, true],
          ['Era', 1, null, true],
          ['Fénix', 4, null, false],
        ]);
      },
      setup,
    );
  });

  test('the organizer decides, it is logged and can be undone', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await run(tieOrder([3, 1, 2]));
        assert.deepEqual((await order(run)).slice(0, 3), [
          ['Era', 1, 'manual', false],
          ['Cóndores', 2, 'manual', false],
          ['Dragones', 3, 'manual', false],
        ]);
        const log = await run(`select 1 from public.audit_log where action = 'tie_order'`);
        assert.equal(log.rows.length, 1);
        await run(`select public.clear_tie_order('${divisionA}', '${team(1)}')`);
        assert.equal((await read(run)).rows[0]!.tied, true);
      },
      setup,
    );
  });

  test('the decision lapses when a result changes', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await run(tieOrder([3, 1, 2]));
        const [match] = (
          await run<{ id: string }>(`select id from public.matches
            where home_team_id = '${team(1)}' and away_team_id = '${team(4)}'`)
        ).rows;
        await run(
          `select public.change_to_forfeit('${match!.id}', 0, false, true, 'No llegaron')`,
        );
        assert.equal((await run(`select 1 from public.standing_decisions
          where division_id = '${divisionA}'`)).rows.length, 0);
        assert.ok((await read(run)).rows.every((r) => r.tiebreaker !== 'manual'));
      },
      setup,
    );
  });

  test('only exactly the tied teams can be ordered', async () => {
    for (const teams of [[1, 2], [1, 2, 4], [4, 1, 2]]) {
      await as(
        db,
        ids.organizerA,
        (run) => assert.rejects(run(tieOrder(teams)), /tie changed/),
        setup,
      );
    }
  });

  test('scorers, other leagues and expired leagues cannot decide', async () => {
    const expire = `update public.subscriptions set status = 'expired'
      where organization_id = '${ids.orgA}';`;
    for (const [user, extra] of [
      [ids.scorer, ''],
      [ids.organizerB, ''],
      [ids.organizerA, expire],
    ] as const) {
      await as(
        db,
        user,
        (run) => assert.rejects(run(tieOrder([3, 1, 2])), /not allowed/),
        setup + extra,
      );
    }
  });
});

describe('no-shows', () => {
  test('the winner takes the points and the score of the rules', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const rows = (await read(run)).rows;
        const of = (name: string) => {
          const r = rows.find((row) => row.name === name)!;
          return [r.played, r.wins, r.losses, r.forfeits, r.points_for, r.points_against, r.table_points];
        };
        assert.deepEqual(of('Cóndores'), [1, 1, 0, 0, 20, 0, 2]);
        assert.deepEqual(of('Dragones'), [1, 0, 1, 1, 0, 20, 0]);
        // Neither showed up: a loss for both.
        assert.deepEqual(of('Era'), [1, 0, 1, 1, 0, 0, 0]);
        assert.deepEqual(of('Fénix'), [1, 0, 1, 1, 0, 0, 0]);
      },
      clean() + forfeit(1, 2, false, true) + forfeit(3, 4, true, true),
    );
  });
});

describe('recalculation', () => {
  const points = async (run: Run, division = divisionA) =>
    Object.fromEntries((await read(run, division)).rows.map((r) => [r.name, r.table_points]));
  const playNext = `update public.matches set status = 'finished', home_score = 30, away_score = 20
    where id = '${ids.matchNextA}';`;

  test('when a no-show is marked and undone', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const before = await points(run);
        await run(`select public.forfeit_match('${ids.matchNextA}', false, true)`);
        assert.equal((await points(run))['Equipo 3'], before['Equipo 3']! + 2);
        await run(`select public.cancel_forfeit('${ids.matchNextA}')`);
        assert.deepEqual(await points(run), before);
      },
    );
  });

  test('when a finished match is corrected', async () => {
    const event = (n: number) =>
      JSON.stringify({
        id: id('ee', n),
        kind: 'score',
        team_id: team(4),
        points: 3,
        period: 1,
        seq: n,
      });
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await run(`select public.correct_match('${ids.matchNextA}', 0,
          '[${event(1)},${event(2)}]', 'Faltaban canastas')`);
        const rows = (await read(run)).rows;
        assert.equal(rows.find((r) => r.name === 'Equipo 4')!.wins, 1);
        assert.equal(rows.find((r) => r.name === 'Equipo 3')!.wins, 0);
      },
      // Team 3 won 2-0 by the events the sheet has.
      `insert into public.match_events (organization_id, match_id, kind, team_id, points, period)
         values ('${ids.orgA}', '${ids.matchNextA}', 'score', '${team(3)}', 2, 1);
       update public.matches set status = 'finished', home_score = 2, away_score = 0
         where id = '${ids.matchNextA}';`,
    );
  });

  test('when the points of the competition change', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await run(`update public.competitions set rules = rules || '{"win_points":3}'
          where id = '${id('a1')}'`);
        assert.equal((await points(run))['Equipo 3'], 3);
      },
      playNext,
    );
  });

  test('when a team is added', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(`update public.divisions set format = 'round_robin' where id = '${divisionA}'`);
      await run(`insert into public.teams (organization_id, division_id, name)
        values ('${ids.orgA}', '${divisionA}', 'Halcones')`);
      assert.equal((await read(run)).rows.length, 5);
    });
  });
});

describe('groups', () => {
  const groups = `${clean()}
    update public.group_teams set group_id = '${id('aa')}' where team_id in ('${team(3)}', '${team(4)}');`;
  const newGroup = `insert into public.groups (id, organization_id, division_id, name)
    values ('${id('aa')}', '${ids.orgA}', '${divisionA}', 'B');`;

  test('each group has its own table', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const table = await read(run);
        assert.deepEqual(
          table.rows.map((r) => [r.group_name, r.name, r.position, r.played]),
          [
            ['A', 'Cóndores', 1, 1],
            ['A', 'Dragones', 2, 1],
            ['B', 'Fénix', 1, 1],
            ['B', 'Era', 2, 1],
          ],
        );
        assert.equal(table.excluded_matches, 1);
      },
      newGroup + groups + results([[1, 60, 2, 50], [4, 60, 3, 50], [1, 90, 3, 10]]),
    );
  });

  test('a team without a group is reported, not listed', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const table = await read(run);
        assert.equal(table.ungrouped_teams, 1);
        assert.equal(table.rows.length, 3);
      },
      `${clean()} delete from public.group_teams where team_id = '${team(4)}';`,
    );
  });
});

describe('access', () => {
  test('a scorer reads the table but cannot edit', async () => {
    await as(db, ids.scorer, async (run) => {
      assert.equal((await read(run)).can_edit, false);
    });
  });

  test('another league, a revoked scorer and anonymous cannot read it', async () => {
    for (const [user, error] of [
      [ids.organizerB, /not allowed/],
      [ids.revokedScorer, /not allowed/],
      [null, /permission denied/],
    ] as const) {
      await as(db, user, (run) => assert.rejects(read(run), error));
    }
  });

  test('nobody writes the table by hand', async () => {
    for (const sql of [
      `update public.standings set position = 1`,
      `insert into public.standing_decisions (organization_id, division_id, team_ids, snapshot)
        values ('${ids.orgA}', '${divisionA}', array['${team(1)}','${team(2)}']::uuid[], '[]')`,
      `select private.recompute_standings('${divisionA}')`,
    ]) {
      await as(db, ids.organizerA, (run) => assert.rejects(run(sql), /permission denied/));
    }
  });

  test('a whole league can still be deleted', async () => {
    await db.transaction(async (tx) => {
      await tx.query(`delete from public.organizations where id = '${ids.orgA}'`);
      const left = await tx.query(`select 1 from public.standings where organization_id = '${ids.orgA}'`);
      assert.equal(left.rows.length, 0);
      await tx.rollback();
    });
  });
});
