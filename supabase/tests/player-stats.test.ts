// Player totals, averages, leaders and attendance corrections.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids, type Run } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});
after(() => db.close());

const division = (league = 'a') => `${league}3000000-0000-0000-0000-000000000000`;
const team = (n: number, league = 'a') => `${league}6000000-0000-0000-0000-00000000000${n}`;
const player = (t: number, n: number, league = 'a') =>
  `${league}6100000-0000-0000-0000-000000000${t}${String(n).padStart(2, '0')}`;
const match = (n: number) => `ad000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const org = (league: string) => (league === 'a' ? ids.orgA : ids.orgB);

const clean = (league = 'a') => `delete from public.matches where division_id = '${division(league)}';`;

/** A finished match between teams 1 and 2. */
const played = (n: number, league = 'a', status = 'finished') => `
  insert into public.matches (id, organization_id, division_id, home_team_id, away_team_id,
    status, capture_method, home_score, away_score)
  values ('${match(n)}', '${org(league)}', '${division(league)}', '${team(1, league)}',
    '${team(2, league)}', '${status}', 'digital', 50, 40);`;

type Shots = [made1: number | null, made2: number | null, made3: number | null, points: number | null];
const line = (n: number, who: number, [m1, m2, m3, points]: Shots, t = 1, league = 'a') => `
  insert into public.match_player_stats
    (organization_id, match_id, team_id, player_id, made_1, made_2, made_3, points, fouls)
  values ('${org(league)}', '${match(n)}', '${team(t, league)}', '${player(t, who, league)}',
    ${m1}, ${m2}, ${m3}, ${points}, 1);`;

/** The example of the plan: the second sheet only had total points. */
const example =
  clean() +
  played(1) + line(1, 1, [2, 3, 2, null]) +
  played(2) + line(2, 1, [null, null, null, 10]) +
  played(3) + line(3, 1, [0, 4, 1, null]);

interface Player {
  player_id: string;
  games: number;
  points: number | null;
  points_average: number | null;
  made_3: number | null;
  made_3_games: number;
  made_3_average: number | null;
  fouls: number;
}
interface Leader {
  category: string;
  position: number;
  player_id: string;
  value: number;
  games: number;
  known_games: number;
}
const stats = async (run: Run, league = 'a') =>
  (
    await run<{ v: { players: Player[]; leaders: Leader[] } }>(
      `select public.get_player_stats('${division(league)}') as v`,
    )
  ).rows[0]!.v;
const of = async (run: Run, who: string) =>
  (await stats(run)).players.find((p) => p.player_id === who)!;
const leaders = async (run: Run, category: string, league = 'a') =>
  (await stats(run, league)).leaders.filter((l) => l.category === category);

describe('totals and averages', () => {
  test('unknown shots are left out of the sum and of the divisor', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const p = await of(run, player(1, 1));
        assert.deepEqual([p.games, p.points, p.points_average], [3, 35, 11.7]);
        // 3 triples in the 2 games where they are known, not in 3.
        assert.deepEqual([p.made_3, p.made_3_games, p.made_3_average], [3, 2, 1.5]);
      },
      example,
    );
  });

  test('never known is null, not zero', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const p = await of(run, player(1, 1));
        assert.deepEqual([p.made_3, p.made_3_average, p.points], [null, null, 10]);
        assert.deepEqual(await leaders(run, 'made_3'), []);
      },
      clean() + played(1) + line(1, 1, [null, null, null, 10]),
    );
  });

  test('no-shows and unfinished matches count for nobody', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        assert.deepEqual(await stats(run), { modality: '5x5', players: [], leaders: [] });
      },
      clean() + played(1, 'a', 'in_progress') + line(1, 1, [1, 1, 1, null]) +
        `insert into public.matches (organization_id, division_id, home_team_id, away_team_id,
          status, forfeit_away, home_score, away_score)
        values ('${ids.orgA}', '${division()}', '${team(1)}', '${team(2)}', 'forfeit', true, 20, 0);`,
    );
  });

  test('3x3 has no triples', async () => {
    await as(
      db,
      ids.organizerB,
      async (run) => {
        const data = await stats(run, 'b');
        assert.equal(data.players[0]!.points, 5);
        assert.ok(data.leaders.every((l) => l.category !== 'made_3'));
      },
      clean('b') + played(1, 'b') + line(1, 1, [1, 2, null, null], 1, 'b'),
    );
  });
});

describe('leaders', () => {
  test('an average needs half of the games of the team', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const average = await leaders(run, 'points_average');
        // Player 2 scored more per game, but in 1 of the 3 games of the team.
        assert.deepEqual(average.map((l) => l.player_id), [player(1, 1)]);
        assert.deepEqual(
          (await leaders(run, 'points')).map((l) => [l.player_id, l.value]),
          [[player(1, 1), 35], [player(1, 2), 30]],
        );
      },
      example + line(1, 2, [0, 0, 10, null]),
    );
  });

  test('players level share the place and incomplete counts are reported', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const triples = await leaders(run, 'made_3');
        assert.deepEqual(triples.map((l) => [l.position, l.value]), [[1, 3], [1, 3]]);
        const first = triples.find((l) => l.player_id === player(1, 1))!;
        assert.deepEqual([first.known_games, first.games], [2, 3]);
      },
      example + line(1, 2, [0, 0, 3, null]),
    );
  });

  test('a correction of the sheet changes them', async () => {
    const basket = JSON.stringify([
      { id: 'ee000000-0000-0000-0000-000000000001', kind: 'score', team_id: team(3),
        player_id: player(3, 1), points: 3, period: 1, seq: 1 },
    ]);
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await run(`select public.correct_match('${ids.matchNextA}', 0, '${basket}', 'faltaba')`);
        assert.equal((await of(run, player(3, 1))).points, 5);
      },
      `insert into public.match_events (organization_id, match_id, kind, team_id, player_id, points, period)
         values ('${ids.orgA}', '${ids.matchNextA}', 'score', '${team(3)}', '${player(3, 1)}', 2, 1);
       update public.matches set status = 'finished', home_score = 2, away_score = 0
         where id = '${ids.matchNextA}';`,
    );
  });
});

describe('attendance correction', () => {
  // Finished 2-0; only the scorer of the basket is marked.
  const setup = `
    insert into public.match_events (organization_id, match_id, kind, team_id, player_id, points, period)
      values ('${ids.orgA}', '${ids.matchNextA}', 'score', '${team(3)}', '${player(3, 1)}', 2, 1);
    insert into public.match_attendance (organization_id, match_id, team_id, player_id)
      values ('${ids.orgA}', '${ids.matchNextA}', '${team(3)}', '${player(3, 1)}');
    update public.matches set status = 'finished', capture_method = 'digital', home_score = 2,
      away_score = 0 where id = '${ids.matchNextA}';`;
  const correct = (players: string[], revision = 0, reason = 'faltaba marcarlo') =>
    `select public.correct_attendance('${ids.matchNextA}', ${revision},
      array[${players.map((p) => `'${p}'`)}]::uuid[], '${reason}')`;
  const inMatch = async (run: Run) =>
    (
      await run<{ player_id: string }>(`select player_id from public.match_player_stats
        where match_id = '${ids.matchNextA}' order by player_id`)
    ).rows.map((r) => r.player_id);

  test('the organizer adds and removes players, with a record', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await run(correct([player(3, 1), player(4, 1)]));
        await run(correct([player(3, 1), player(4, 1)]));
        assert.deepEqual(await inMatch(run), [player(3, 1), player(4, 1)]);
        assert.equal((await of(run, player(4, 1))).games, 1);
        const log = await run(`select 1 from public.audit_log where action = 'attendance'`);
        assert.equal(log.rows.length, 1);
        // Unmarking the one who scored does not remove them.
        await run(correct([], 1));
        assert.deepEqual(await inMatch(run), [player(3, 1)]);
      },
      setup,
    );
  });

  test('needs a reason and the current revision', async () => {
    for (const [sql, error] of [
      [correct([player(4, 1)], 0, ' '), /reason is required/],
      [correct([player(4, 1)], 7), /someone else changed/],
    ] as const) {
      await as(db, ids.organizerA, (run) => assert.rejects(run(sql), error), setup);
    }
  });

  test('scorers, other leagues and expired leagues cannot', async () => {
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
        (run) => assert.rejects(run(correct([player(4, 1)])), /not allowed/),
        setup + extra,
      );
    }
  });

  test('whoever left the team stays on the sheet', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const sheet = (
          await run<{ v: { players: { player_id: string }[] } }>(
            `select public.get_sheet('${ids.matchNextA}') as v`,
          )
        ).rows[0]!.v;
        assert.ok(sheet.players.some((p) => p.player_id === player(3, 2)));
      },
      `${setup} insert into public.match_attendance values
        ('${ids.orgA}', '${ids.matchNextA}', '${team(3)}', '${player(3, 2)}');
      update public.roster_entries set active = false where player_id = '${player(3, 2)}';`,
    );
  });
});

describe('access', () => {
  test('members read; other leagues and anonymous do not', async () => {
    await as(db, ids.scorer, async (run) => {
      assert.ok((await stats(run)).players.length > 0);
    });
    for (const [user, error] of [
      [ids.organizerB, /not allowed/],
      [ids.revokedScorer, /not allowed/],
      [null, /permission denied/],
    ] as const) {
      await as(db, user, (run) => assert.rejects(stats(run), error));
    }
  });

  test('the public sees leaders without photos, abbreviated when asked', async () => {
    await as(
      db,
      null,
      async (run) => {
        const rows = (await run<{ player_name: string }>(
          `select * from public.public_leaders('liga-norte')`,
        )).rows;
        assert.ok(rows.length > 0);
        assert.ok(rows.every((r) => / P\.$/.test(r.player_name)));
        assert.ok(!Object.keys(rows[0]!).some((k) => k.includes('photo')));
      },
      `update public.divisions set abbreviate_player_names = true`,
    );
  });
});
