// Phase 5, part 1: who qualifies, seeding and who meets whom.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids, type Run } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});
after(() => db.close());

const org = ids.orgA;
const division = 'ad000000-0000-0000-0000-000000000001';
const team = (n: number) => `ae000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const group = (n: number) => `af000000-0000-0000-0000-${String(n).padStart(12, '0')}`;

/** A new division with teams T01, T02... and no matches. */
const fresh = (teams: number, format = 'round_robin') => `
  insert into public.categories (id, organization_id, name)
    values ('${division}', '${org}', 'Llaves');
  insert into public.divisions (id, organization_id, competition_id, category_id, branch, format)
    select '${division}', '${org}', competition_id, '${division}', 'men', '${format}'
    from public.divisions where organization_id = '${org}' limit 1;
  insert into public.teams (id, organization_id, division_id, name) values
    ${Array.from({ length: teams }, (_, i) =>
      `('${team(i + 1)}', '${org}', '${division}', 'T${String(i + 1).padStart(2, '0')}')`,
    ).join(',')};`;

const finished = (home: number, away: number, homeScore: number, awayScore: number) => `
  insert into public.matches (organization_id, division_id, home_team_id, away_team_id, status,
    home_score, away_score)
  values ('${org}', '${division}', '${team(home)}', '${team(away)}', 'finished',
    ${homeScore}, ${awayScore});`;

/** Everyone plays everyone and the lower number always wins, so Tn finishes n-th. */
const inOrder = (teams: number[]) =>
  teams
    .flatMap((a, i) => teams.slice(i + 1).map((b) => finished(a, b, 60, 50 - (b - a))))
    .join('\n');

const league = (n: number) => fresh(n) + inOrder(Array.from({ length: n }, (_, i) => i + 1));

/** Groups of consecutive team numbers, each one finishing in number order. */
function grouped(...sizes: number[]) {
  let next = 1;
  const groups = sizes.map((size) => Array.from({ length: size }, () => next++));
  return (
    fresh(next - 1, 'groups_playoffs') +
    groups
      .map(
        (teams, g) =>
          `insert into public.groups (id, organization_id, division_id, name)
             values ('${group(g + 1)}', '${org}', '${division}', '${'ABCDEFGH'[g]}');` +
          teams
            .map(
              (n) => `insert into public.group_teams
                values ('${org}', '${division}', '${group(g + 1)}', '${team(n)}');`,
            )
            .join('') +
          inOrder(teams),
      )
      .join('\n')
  );
}

interface Plan {
  qualifiers: number;
  per_group: number | null;
  size: number;
  byes: number;
  seeds: { seed: number; name: string; group_name: string | null }[];
  pairs: { home_seed: number; away_seed: number | null }[];
  problems: { code: string; teams?: string[]; ids?: string[] }[];
  warnings: { code: string; count?: number }[];
}

const preview = async (run: Run, options: object = {}) =>
  (
    await run<{ p: Plan }>(
      `select public.preview_playoffs('${division}', '${JSON.stringify(options)}') as p`,
    )
  ).rows[0]!.p;
const generate = (options: object = {}, confirmMissing = false) =>
  `select public.generate_playoffs('${division}', '${JSON.stringify(options)}', ${confirmMissing})`;
const pairs = (plan: Plan) => plan.pairs.map((p) => [p.home_seed, p.away_seed]);
const codes = (plan: Plan) => plan.problems.map((p) => p.code);

interface Series {
  round: number;
  position: number;
  is_third_place: boolean;
  home_seed: number | null;
  home_name: string | null;
  away_seed: number | null;
  away_name: string | null;
  matches: { game: number; home_name: string; away_name: string }[];
}
interface Playoffs {
  bracket: null | { method: string; size: number; started: boolean; series: Series[] };
}
const read = async (run: Run) =>
  (await run<{ p: Playoffs }>(`select public.get_playoffs('${division}') as p`)).rows[0]!.p;

const organizer = (setup: string, body: (run: Run) => Promise<void>) =>
  as(db, ids.organizerA, body, setup);

describe('first round', () => {
  const cases: [teams: number, options: object, byes: number, expected: (number | null)[][]][] = [
    [2, {}, 0, [[1, 2]]],
    [4, { qualifiers: 3, allow_byes: true }, 1, [[1, null], [2, 3]]],
    [8, {}, 0, [[1, 8], [4, 5], [2, 7], [3, 6]]],
    [7, { qualifiers: 6, allow_byes: true }, 2, [[1, null], [4, 5], [2, null], [3, 6]]],
    [8, { qualifiers: 7, allow_byes: true }, 1, [[1, null], [4, 5], [2, 7], [3, 6]]],
    [
      12,
      { qualifiers: 12, allow_byes: true },
      4,
      [[1, null], [8, 9], [4, null], [5, 12], [2, null], [7, 10], [3, null], [6, 11]],
    ],
    [
      16,
      { qualifiers: 16 },
      0,
      [[1, 16], [8, 9], [4, 13], [5, 12], [2, 15], [7, 10], [3, 14], [6, 11]],
    ],
  ];
  for (const [teams, options, byes, expected] of cases) {
    const title = (options as { qualifiers?: number }).qualifiers ?? teams;
    test(`${title} qualifiers of ${teams} teams`, async () => {
      await organizer(league(teams), async (run) => {
        const plan = await preview(run, options);
        assert.deepEqual(codes(plan), []);
        assert.equal(plan.byes, byes);
        assert.deepEqual(pairs(plan), expected);
        assert.deepEqual(plan.seeds.map((s) => s.name), plan.seeds.map((s) => `T${String(s.seed).padStart(2, '0')}`));
      });
    });
  }

  test('32 qualifiers', async () => {
    await organizer(league(32), async (run) => {
      const plan = await preview(run, { qualifiers: 32 });
      assert.deepEqual(codes(plan), []);
      assert.equal(plan.pairs.length, 16);
      assert.ok(plan.pairs.every((p) => p.home_seed + p.away_seed! === 33));
    });
  });

  test('by default, the largest power of two up to 8', async () => {
    await organizer(league(7), async (run) => {
      const plan = await preview(run);
      assert.deepEqual([plan.qualifiers, plan.byes], [4, 0]);
    });
  });
});

describe('byes', () => {
  for (const qualifiers of [3, 5, 6, 7]) {
    test(`${qualifiers} qualifiers need authorization`, async () => {
      await organizer(league(8), async (run) => {
        assert.deepEqual(codes(await preview(run, { qualifiers })), ['needs_byes']);
        await assert.rejects(run(generate({ qualifiers })), /playoffs blocked: needs_byes/);
      });
    });
  }

  test('more qualifiers than teams', async () => {
    await organizer(league(6), async (run) => {
      assert.deepEqual(codes(await preview(run, { qualifiers: 8 })), ['invalid_size']);
    });
  });
});

describe('groups', () => {
  const sameGroup = (plan: Plan) =>
    plan.pairs.filter(
      (p) =>
        p.away_seed !== null &&
        plan.seeds[p.home_seed - 1]!.group_name === plan.seeds[p.away_seed - 1]!.group_name,
    );

  test('firsts are seeded before seconds, and nobody meets its own group', async () => {
    await organizer(grouped(4, 4), async (run) => {
      const plan = await preview(run);
      assert.deepEqual([plan.qualifiers, plan.per_group], [8, 4]);
      assert.deepEqual(
        plan.seeds.slice(0, 2).map((s) => s.group_name).sort(),
        ['A', 'B'],
      );
      assert.deepEqual(sameGroup(plan), []);
      // The best four keep their places.
      assert.deepEqual(plan.pairs.map((p) => p.home_seed), [1, 4, 2, 3]);
    });
  });

  for (const [sizes, perGroup] of [
    [[3, 3], 3],
    [[6, 6], 4],
    [[4, 4, 4], 2],
    [[4, 4, 4], 4],
    [[3, 4, 3, 3], 2],
    [[5, 4, 3], 3],
  ] as const) {
    test(`groups of ${sizes.join(', ')}, ${perGroup} each`, async () => {
      await organizer(grouped(...sizes), async (run) => {
        const plan = await preview(run, {
          per_group: perGroup,
          allow_byes: true,
          order: [],
        });
        // Groups of equal results can tie across; the order settles it.
        const tied = plan.problems.flatMap((p) => p.ids ?? []);
        const settled = await preview(run, { per_group: perGroup, allow_byes: true, order: tied });
        assert.deepEqual(codes(settled), []);
        assert.equal(settled.qualifiers, perGroup * sizes.length);
        assert.deepEqual(sameGroup(settled), []);
        assert.deepEqual(settled.warnings, []);
      });
    });
  }

  test('level across groups: the organizer orders them', async () => {
    await organizer(grouped(2, 2), async (run) => {
      const plan = await preview(run, { per_group: 1 });
      assert.deepEqual(codes(plan), ['cross_tie']);
      const [first, second] = plan.problems[0]!.ids!;
      const settled = await preview(run, { per_group: 1, order: [second, first] });
      assert.deepEqual(codes(settled), []);
      assert.equal(settled.seeds[0]!.name, plan.problems[0]!.teams![1]);
    });
  });

  test('a team without group stops it', async () => {
    await organizer(
      grouped(3, 3) +
        `insert into public.teams (organization_id, division_id, name)
           values ('${org}', '${division}', 'Nuevo');`,
      async (run) => {
        assert.ok(codes(await preview(run, { per_group: 2 })).includes('ungrouped'));
      },
    );
  });
});

describe('what stops the bracket', () => {
  // T01 > T02 > T03 > T01 with the same score, all beating T04 and T05.
  const circle = [
    finished(1, 2, 60, 50),
    finished(2, 3, 60, 50),
    finished(3, 1, 60, 50),
    ...[1, 2, 3].flatMap((a) => [finished(a, 4, 60, 40), finished(a, 5, 60, 40)]),
    finished(4, 5, 60, 40),
  ].join('');

  for (const qualifiers of [2, 4]) {
    test(`a tie ${qualifiers === 2 ? 'across the cut' : 'among the qualifiers'}`, async () => {
      await organizer(fresh(5) + circle, async (run) => {
        const plan = await preview(run, { qualifiers });
        assert.deepEqual(codes(plan), ['tie']);
        assert.deepEqual(plan.problems[0]!.teams, ['T01', 'T02', 'T03']);
      });
    });
  }

  test('a tie below the cut does not', async () => {
    const below = [
      finished(2, 3, 60, 50),
      finished(3, 4, 60, 50),
      finished(4, 2, 60, 50),
      ...[2, 3, 4].map((n) => finished(1, n, 60, 40)),
    ].join('');
    await organizer(fresh(4) + below, async (run) => {
      // T02 to T04 share second place, so only the champion qualifies cleanly.
      assert.deepEqual(codes(await preview(run, { qualifiers: 2 })), ['tie']);
    });
    await organizer(
      fresh(4) +
        [
          finished(1, 2, 60, 40),
          finished(1, 3, 60, 40),
          finished(1, 4, 60, 40),
          finished(2, 3, 60, 40),
          finished(2, 4, 60, 40),
          finished(3, 4, 60, 50),
          finished(4, 3, 60, 50),
        ].join(''),
      async (run) => {
        const plan = await preview(run, { qualifiers: 2 });
        assert.deepEqual(codes(plan), []);
      },
    );
  });

  test('teams that never played are level', async () => {
    await organizer(fresh(4), async (run) => {
      assert.ok(codes(await preview(run)).includes('tie'));
    });
  });

  test('matches still to be played', async () => {
    await organizer(
      league(4) +
        `insert into public.matches (organization_id, division_id, home_team_id, away_team_id)
           values ('${org}', '${division}', '${team(1)}', '${team(2)}');`,
      async (run) => {
        assert.deepEqual(codes(await preview(run)), ['pending']);
        await assert.rejects(run(generate()), /playoffs blocked: pending/);
      },
    );
  });

  test('teams that never met need confirmation', async () => {
    // T05 has not played T04 yet, but the places are already clear.
    const setup =
      fresh(4) +
      [
        finished(1, 2, 60, 40),
        finished(1, 3, 60, 40),
        finished(1, 4, 60, 40),
        finished(2, 3, 60, 40),
        finished(2, 4, 60, 40),
      ].join('');
    await organizer(setup, async (run) => {
      const plan = await preview(run, { qualifiers: 2 });
      assert.deepEqual(plan.warnings, [{ code: 'missing', count: 1 }]);
    });
    await organizer(setup, async (run) => {
      await assert.rejects(run(generate({ qualifiers: 2 })), /playoffs blocked: missing/);
    });
    await organizer(setup, async (run) => {
      await run(generate({ qualifiers: 2 }, true));
      assert.equal((await read(run)).bracket!.series.length, 1);
    });
  });
});

describe('generated bracket', () => {
  const names = (s: Series) => [s.round, s.position, s.home_name, s.away_name];

  test('8 teams: four quarterfinals, two semifinals and a final', async () => {
    await organizer(league(8), async (run) => {
      await run(generate());
      const { series, size, started, method } = (await read(run)).bracket!;
      assert.deepEqual([size, started, method], [8, false, 'standings']);
      assert.deepEqual(series.map((s) => s.round), [1, 1, 1, 1, 2, 2, 3]);
      assert.deepEqual(names(series[0]!), [1, 1, 'T01', 'T08']);
      assert.deepEqual(series.slice(0, 4).map((s) => s.matches.length), [1, 1, 1, 1]);
      assert.deepEqual(series.slice(4).map((s) => s.matches.length), [0, 0, 0]);
    });
  });

  test('byes wait in the second round, and best of 3 creates two games', async () => {
    await organizer(league(6), async (run) => {
      await run(generate({ qualifiers: 6, allow_byes: true, series_length: 3, third_place: true }));
      const { series } = (await read(run)).bracket!;
      assert.deepEqual(series.map(names), [
        [1, 2, 'T04', 'T05'],
        [1, 4, 'T03', 'T06'],
        [2, 1, 'T01', null],
        [2, 2, 'T02', null],
        [3, 1, null, null],
        [3, 1, null, null],
      ]);
      assert.equal(series[5]!.is_third_place, true);
      assert.deepEqual(
        series[0]!.matches.map((m) => [m.game, m.home_name, m.away_name]),
        [[1, 'T04', 'T05'], [2, 'T05', 'T04']],
      );
    });
  });

  test('12 teams', async () => {
    await organizer(league(12), async (run) => {
      await run(generate({ qualifiers: 12, allow_byes: true }));
      const { series } = (await read(run)).bracket!;
      assert.deepEqual(
        [1, 2, 3, 4].map((round) => series.filter((s) => s.round === round).length),
        [4, 4, 2, 1],
      );
    });
  });

  test('playoff matches carry their stage and stay out of the table', async () => {
    await organizer(grouped(3, 3), async (run) => {
      await run(generate({ per_group: 2, order: [team(1), team(4), team(2), team(5)] }));
      const rows = (
        await run<Record<string, unknown>>(
          `select round, group_name, series_round, series_rounds, series_game
             from public.match_list(division => '${division}') where series_id is not null`,
        )
      ).rows;
      assert.equal(rows.length, 2);
      assert.deepEqual(rows[0], {
        round: null,
        group_name: null,
        series_round: 1,
        series_rounds: 2,
        series_game: 1,
      });
    });
  });

  test('it cannot be generated twice', async () => {
    await organizer(league(4), async (run) => {
      await run(generate());
      await assert.rejects(run(generate()), /already exists/);
    });
  });
});

describe('direct elimination', () => {
  test('the draw uses every team once', async () => {
    await organizer(fresh(6, 'single_elimination'), async (run) => {
      await run(generate({ method: 'draw', allow_byes: true }));
      const { series, method } = (await read(run)).bracket!;
      assert.equal(method, 'draw');
      const teams = series.flatMap((s) => [s.home_name, s.away_name]).filter(Boolean);
      assert.equal(new Set(teams).size, 6);
      assert.equal(teams.length, 6);
    });
  });

  test('by hand, the order is the seeding', async () => {
    await organizer(fresh(4, 'single_elimination'), async (run) => {
      await run(generate({ method: 'manual', order: [team(3), team(1), team(4), team(2)] }));
      const { series } = (await read(run)).bracket!;
      assert.deepEqual(series.map((s) => [s.home_name, s.away_name]), [
        ['T03', 'T02'],
        ['T01', 'T04'],
        [null, null],
      ]);
    });
  });

  test('the order must name every team once', async () => {
    await organizer(fresh(4, 'single_elimination'), async (run) => {
      const order = [team(1), team(1), team(2), team(3)];
      assert.deepEqual(codes(await preview(run, { method: 'manual', order })), ['bad_order']);
    });
  });
});

describe('protections', () => {
  const made = () => league(4);

  test('playoff matches keep their teams', async () => {
    await organizer(made(), async (run) => {
      await run(generate());
      await assert.rejects(
        run(`update public.matches set home_team_id = '${team(2)}'
             where division_id = '${division}' and playoff_series_id is not null
               and home_team_id = '${team(1)}'`),
        /come from the bracket/,
      );
    });
  });

  test('they can be scheduled but not deleted', async () => {
    await organizer(made(), async (run) => {
      await run(generate());
      const where = `where division_id = '${division}' and playoff_series_id is not null`;
      const updated = await run(`update public.matches set scheduled_at = now() ${where}`);
      assert.equal(updated.affectedRows, 2);
      const deleted = await run(`delete from public.matches ${where}`);
      assert.equal(deleted.affectedRows, 0);
    });
  });

  test('replacing the schedule leaves them', async () => {
    await organizer(fresh(4, 'single_elimination'), async (run) => {
      await run(generate());
      await run(`select public.save_schedule('${division}', '[]', true)`);
      const left = await run(`select 1 from public.matches where division_id = '${division}'`);
      assert.equal(left.rows.length, 2);
    });
  });

  test('the options cannot be changed by hand', async () => {
    await organizer(made(), async (run) => {
      await assert.rejects(
        run(`update public.divisions set playoff_allow_byes = true where id = '${division}'`),
        /permission denied/,
      );
    });
  });

  test('it can be deleted until a game starts', async () => {
    await organizer(made(), async (run) => {
      await run(generate());
      await run(`select public.delete_playoffs('${division}')`);
      assert.equal((await read(run)).bracket, null);
      const left = await run(
        `select 1 from public.matches where division_id = '${division}'
           and playoff_series_id is not null`,
      );
      assert.equal(left.rows.length, 0);
    });
    await organizer(made(), async (run) => {
      await run(generate());
      const match = (
        await run<{ match_id: string }>(
          `select match_id from public.match_list(division => '${division}')
             where series_id is not null limit 1`,
        )
      ).rows[0]!.match_id;
      await run(`select public.open_sheet('${match}', gen_random_uuid())`);
      await assert.rejects(run(`select public.delete_playoffs('${division}')`), /already started/);
    });
  });
});

describe('permissions', () => {
  const setup = () => league(4);

  test('a scorer reads the bracket but cannot make or delete it', async () => {
    await as(
      db,
      ids.scorer,
      async (run) => {
        assert.equal((await read(run)).bracket, null);
        await assert.rejects(run(generate()), /not allowed/);
      },
      setup(),
    );
  });

  test('another league cannot read, preview, generate or delete', async () => {
    for (const sql of [
      `select public.get_playoffs('${division}')`,
      `select public.preview_playoffs('${division}', '{}')`,
      generate(),
      `select public.delete_playoffs('${division}')`,
    ]) {
      await as(db, ids.organizerB, async (run) => assert.rejects(run(sql), /not allowed/), setup());
    }
  });

  test('anonymous cannot call them', async () => {
    await as(db, null, async (run) => assert.rejects(run(generate()), /permission denied/), setup());
  });

  test('an expired league cannot generate', async () => {
    await organizer(
      setup() +
        `update public.subscriptions set status = 'expired' where organization_id = '${org}';`,
      async (run) => assert.rejects(run(generate()), /not allowed/),
    );
  });
});
