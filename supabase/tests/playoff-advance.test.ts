// Phase 5, part 2: winners advance, series, third place and corrections.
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
const division = 'bd000000-0000-0000-0000-000000000001';
const team = (n: number) => `be000000-0000-0000-0000-${String(n).padStart(12, '0')}`;
const name = (n: number) => `T${String(n).padStart(2, '0')}`;

/** A new division with teams T01, T02... and no matches. */
const fresh = (teams: number, format: string) => `
  insert into public.categories (id, organization_id, name)
    values ('${division}', '${org}', 'Avance');
  insert into public.divisions (id, organization_id, competition_id, category_id, branch, format)
    select '${division}', '${org}', competition_id, '${division}', 'men', '${format}'
    from public.divisions where organization_id = '${org}' limit 1;
  insert into public.teams (id, organization_id, division_id, name) values
    ${Array.from({ length: teams }, (_, i) =>
      `('${team(i + 1)}', '${org}', '${division}', '${name(i + 1)}')`,
    ).join(',')};`;

/** Everyone plays everyone and the lower number wins, so Tn finishes n-th. */
const league = (n: number) =>
  fresh(n, 'round_robin') +
  Array.from({ length: n }, (_, a) =>
    Array.from(
      { length: n - a - 1 },
      (_, k) => `insert into public.matches (organization_id, division_id, home_team_id,
          away_team_id, status, home_score, away_score)
        values ('${org}', '${division}', '${team(a + 1)}', '${team(a + k + 2)}', 'finished',
          60, ${50 - k});`,
    ).join(''),
  ).join('');

interface Game {
  match_id: string;
  game: number;
  status: string;
  home_name: string;
  away_name: string;
  local_date: string | null;
}
interface Series {
  id: string;
  round: number;
  position: number;
  is_third_place: boolean;
  home_team_id: string | null;
  away_team_id: string | null;
  home_name: string | null;
  away_name: string | null;
  winner_team_id: string | null;
  decided: boolean;
  needs_review: boolean;
  can_decide: boolean;
  matches: Game[];
}
interface Bracket {
  started: boolean;
  stale: boolean;
  series: Series[];
}

const bracket = async (run: Run) =>
  (await run<{ p: { bracket: Bracket } }>(`select public.get_playoffs('${division}') as p`))
    .rows[0]!.p.bracket;
const series = async (run: Run, round: number, position = 1, third = false) =>
  (await bracket(run)).series.find(
    (s) => s.round === round && s.position === position && s.is_third_place === third,
  )!;
const teams = (s: Series) => [s.home_name, s.away_name];
const winner = (s: Series) =>
  s.winner_team_id === null
    ? null
    : s.winner_team_id === s.home_team_id
      ? s.home_name
      : s.away_name;

/** Plays a game on the sheet: one basket for the winner, then it is closed. */
async function play(run: Run, round: number, position: number, game: number, who: string, third = false) {
  const s = await series(run, round, position, third);
  const match = s.matches.find((m) => m.game === game)!;
  const side = s.home_name === who ? s.home_team_id : s.away_team_id;
  const event = crypto.randomUUID();
  const device = crypto.randomUUID();
  await run(`select public.open_sheet('${match.match_id}', '${device}')`);
  await run(`select public.sync_events('${match.match_id}', '${device}',
    '[{"id":"${event}","kind":"score","team_id":"${side}","points":2,"period":1}]')`);
  await run(`select public.finish_match('${match.match_id}', '${device}', array['${event}']::uuid[])`);
  return match.match_id;
}

const absent = async (run: Run, round: number, position: number, game: number, who: 'home' | 'away' | 'both') => {
  const s = await series(run, round, position);
  const match = s.matches.find((m) => m.game === game)!;
  // "who" is about the series; the match may have the teams the other way round.
  const home = who === 'both' || (who === 'home') === (match.home_name === s.home_name);
  const away = who === 'both' || (who === 'away') === (match.home_name === s.home_name);
  await run(`select public.forfeit_match('${match.match_id}', ${home}, ${away})`);
  return match.match_id;
};

const generate = (run: Run, options: object = {}) =>
  run(`select public.generate_playoffs('${division}', '${JSON.stringify(options)}', true)`);

const organizer = (setup: string, body: (run: Run) => Promise<void>) =>
  as(db, ids.organizerA, body, setup);

describe('advance', () => {
  test('8 teams to a champion and a third place', async () => {
    await organizer(league(8), async (run) => {
      await generate(run, { third_place: true });
      for (let position = 1; position <= 4; position++) {
        const s = await series(run, 1, position);
        await play(run, 1, position, 1, s.home_name!);
      }
      assert.deepEqual(teams(await series(run, 2, 1)), ['T01', 'T04']);
      assert.deepEqual(teams(await series(run, 2, 2)), ['T02', 'T03']);
      assert.equal((await series(run, 2, 1)).matches.length, 1);
      await play(run, 2, 1, 1, 'T01');
      assert.equal((await series(run, 3, 1, true)).matches.length, 0);
      await play(run, 2, 2, 1, 'T03');
      assert.deepEqual(teams(await series(run, 3)), ['T01', 'T03']);
      assert.deepEqual(teams(await series(run, 3, 1, true)), ['T04', 'T02']);
      await play(run, 3, 1, 1, 'T03');
      await play(run, 3, 1, 1, 'T02', true);
      assert.equal(winner(await series(run, 3)), 'T03');
      assert.equal(winner(await series(run, 3, 1, true)), 'T02');
    });
  });

  test('a bye team meets the winner of the first round', async () => {
    await organizer(league(6), async (run) => {
      await generate(run, { qualifiers: 6, allow_byes: true });
      await play(run, 1, 2, 1, 'T05');
      const semi = await series(run, 2, 1);
      assert.deepEqual(teams(semi), ['T01', 'T05']);
      // The better seed hosts.
      assert.deepEqual(semi.matches.map((m) => m.home_name), ['T01']);
    });
  });

  test('the table ignores playoff games', async () => {
    await organizer(league(4), async (run) => {
      const table = async () =>
        (await run(`select public.get_standings('${division}') -> 'rows' as r`)).rows[0];
      const before = await table();
      await generate(run);
      await play(run, 1, 1, 1, 'T04');
      assert.deepEqual(await table(), before);
    });
  });
});

describe('best of 3', () => {
  const made = async (run: Run) => generate(run, { series_length: 3 });

  test('2-0: there is no third game', async () => {
    await organizer(league(4), async (run) => {
      await made(run);
      await play(run, 1, 1, 1, 'T01');
      assert.equal(winner(await series(run, 1, 1)), null);
      await play(run, 1, 1, 2, 'T01');
      const s = await series(run, 1, 1);
      assert.equal(winner(s), 'T01');
      assert.deepEqual(s.matches.map((m) => m.game), [1, 2]);
      assert.deepEqual(teams(await series(run, 2)), ['T01', null]);
    });
  });

  test('1-1: the third game appears, hosted by the better seed', async () => {
    await organizer(league(4), async (run) => {
      await made(run);
      await play(run, 1, 1, 1, 'T01');
      await play(run, 1, 1, 2, 'T04');
      const s = await series(run, 1, 1);
      assert.deepEqual(s.matches.map((m) => [m.game, m.home_name]), [[1, 'T01'], [2, 'T04'], [3, 'T01']]);
      await play(run, 1, 1, 3, 'T04');
      assert.equal(winner(await series(run, 1, 1)), 'T04');
    });
  });

  test('a correction to 2-0 removes the third game, after confirming', async () => {
    await organizer(league(4), async (run) => {
      await made(run);
      await play(run, 1, 1, 1, 'T01');
      const second = await play(run, 1, 1, 2, 'T04');
      // T04 did not show up to game 2 after all: T01 has two wins.
      await run(`select public.change_to_forfeit('${second}', 1, true, false, 'error', true)`);
      const s = await series(run, 1, 1);
      assert.equal(winner(s), 'T01');
      assert.deepEqual(s.matches.map((m) => m.game), [1, 2]);
    });
  });
});

describe('no-shows', () => {
  test('one team: the other advances', async () => {
    await organizer(league(4), async (run) => {
      await generate(run);
      await absent(run, 1, 1, 1, 'home');
      assert.equal(winner(await series(run, 1, 1)), 'T04');
    });
  });

  test('both: nobody advances until the organizer decides', async () => {
    await organizer(league(4), async (run) => {
      await generate(run);
      await absent(run, 1, 1, 1, 'both');
      const s = await series(run, 1, 1);
      assert.deepEqual([winner(s), s.can_decide], [null, true]);
      await run(`select public.decide_series('${s.id}', '${team(4)}', 'mejor récord')`);
      const decided = await series(run, 1, 1);
      assert.deepEqual([winner(decided), decided.decided], ['T04', true]);
      assert.deepEqual(teams(await series(run, 2)), ['T04', null]);
    });
  });

  test('a decision is dropped when the game is rescheduled', async () => {
    await organizer(league(4), async (run) => {
      await generate(run);
      const match = await absent(run, 1, 1, 1, 'both');
      const s = await series(run, 1, 1);
      await run(`select public.decide_series('${s.id}', '${team(1)}', 'x')`);
      await run(`select public.cancel_forfeit('${match}', true)`);
      const after = await series(run, 1, 1);
      assert.deepEqual([winner(after), after.decided], [null, false]);
    });
  });

  test('in a series that game counts for no one', async () => {
    await organizer(league(4), async (run) => {
      await generate(run, { series_length: 3 });
      await absent(run, 1, 1, 1, 'both');
      await play(run, 1, 1, 2, 'T01');
      assert.equal((await series(run, 1, 1)).matches.length, 3);
      await play(run, 1, 1, 3, 'T04');
      const s = await series(run, 1, 1);
      assert.deepEqual([winner(s), s.can_decide], [null, true]);
    });
  });

  test('it cannot be decided by hand while games give an answer or are pending', async () => {
    await organizer(league(4), async (run) => {
      await generate(run);
      const s = await series(run, 1, 1);
      await assert.rejects(
        run(`select public.decide_series('${s.id}', '${team(1)}', 'x')`),
        /cannot be decided/,
      );
    });
  });
});

describe('corrections', () => {
  /** T01 and T02 win their semifinals; returns the first semifinal. */
  async function semis(run: Run) {
    await generate(run, { third_place: true });
    const first = await play(run, 1, 1, 1, 'T01');
    await play(run, 1, 2, 1, 'T02');
    return first;
  }
  const flip = (match: string, confirmed: boolean) =>
    `select public.change_to_forfeit('${match}', 1, true, false, 'capturado al revés', ${confirmed})`;

  test('it warns first and changes nothing', async () => {
    await organizer(league(4), async (run) => {
      const match = await semis(run);
      await assert.rejects(run(flip(match, false)), /playoffs would change: winner,teams/);
    });
  });

  test('confirmed, the right team takes its place and the schedule stays', async () => {
    await organizer(league(4), async (run) => {
      const match = await semis(run);
      const final = await series(run, 2);
      await run(`update public.matches set scheduled_at = '2027-01-10 18:00Z'
        where id = '${final.matches[0]!.match_id}'`);
      await run(flip(match, true));
      const after = await series(run, 2);
      assert.deepEqual(teams(after), ['T04', 'T02']);
      assert.equal(after.needs_review, false);
      assert.equal(after.matches[0]!.match_id, final.matches[0]!.match_id);
      assert.equal(after.matches[0]!.local_date, '2027-01-10');
      assert.deepEqual(teams(await series(run, 2, 1, true)), ['T01', 'T03']);
    });
  });

  test('if the next series already started, what was played stays for review', async () => {
    await organizer(league(4), async (run) => {
      const match = await semis(run);
      await play(run, 2, 1, 1, 'T01');
      await run(flip(match, true));
      const final = await series(run, 2);
      assert.deepEqual(teams(final), ['T01', 'T02']);
      assert.deepEqual([winner(final), final.needs_review], ['T01', true]);
      // The third place game had not started, so it takes the right loser.
      assert.deepEqual(teams(await series(run, 2, 1, true)), ['T01', 'T03']);
    });
  });

  test('opening the sheet counts as started', async () => {
    await organizer(league(4), async (run) => {
      const match = await semis(run);
      const final = await series(run, 2);
      await run(`select public.open_sheet('${final.matches[0]!.match_id}', gen_random_uuid())`);
      await run(flip(match, true));
      assert.deepEqual(teams(await series(run, 2)), ['T01', 'T02']);
      assert.equal((await series(run, 2)).needs_review, true);
    });
  });

  test('a score change with the same winner needs no confirmation', async () => {
    await organizer(league(4), async (run) => {
      const match = await semis(run);
      const s = await series(run, 1, 1);
      await run(`select public.correct_match('${match}', 1,
        '[{"id":"${crypto.randomUUID()}","kind":"score","team_id":"${s.home_team_id}","points":1,"period":1}]',
        'faltaba un punto')`);
    });
  });

  const moved = `update public.matches set home_score = 40, away_score = 90
    where division_id = '${division}' and home_team_id = '${team(1)}'
      and away_team_id = '${team(2)}' and playoff_series_id is null`;

  test('a changed table is flagged, and the bracket can be made again', async () => {
    await as(db, ids.organizerA, async (run) => {
      await generate(run);
      const game = (await series(run, 1, 1)).matches[0]!.match_id;
      await run(`update public.matches set scheduled_at = '2027-02-01 18:00Z' where id = '${game}'`);
      assert.equal((await bracket(run)).stale, false);
    }, league(4));

    // T02 beat T01 after all: the semifinals are others now.
    await as(db, ids.organizerA, async (run) => {
      await run(`select public.regenerate_playoffs('${division}')`);
      const after = await bracket(run);
      assert.equal(after.stale, false);
      const first = after.series[0]!;
      assert.deepEqual(teams(first), ['T02', 'T04']);
      // A new pair has no date yet.
      assert.equal(first.matches[0]!.local_date, null);
    }, league(4) + generated(4) + moved);

    await as(db, ids.organizerA, async (run) => {
      assert.equal((await bracket(run)).stale, true);
    }, league(4) + generated(4) + moved);
  });

  test('a series that keeps its teams keeps its date', async () => {
    await organizer(league(4), async (run) => {
      await generate(run);
      const game = (await series(run, 1, 1)).matches[0]!.match_id;
      await run(`update public.matches set scheduled_at = '2027-02-01 18:00Z' where id = '${game}'`);
      await run(`select public.regenerate_playoffs('${division}')`);
      assert.equal((await series(run, 1, 1)).matches[0]!.local_date, '2027-02-01');
    });
  });

  test('not once a game started', async () => {
    await organizer(league(4), async (run) => {
      await generate(run);
      await play(run, 1, 1, 1, 'T01');
      await assert.rejects(run(`select public.regenerate_playoffs('${division}')`), /already started/);
    });
  });
});

/** The bracket made by the organizer as part of the setup. */
const generated = (n: number) => `
  select set_config('request.jwt.claim.sub', '${ids.organizerA}', true);
  select public.generate_playoffs('${division}', '{"qualifiers":${n}}', true);`;

describe('permissions', () => {
  const setup = () =>
    league(4) +
    generated(4) +
    `update public.matches set status = 'forfeit', forfeit_home = true, forfeit_away = true,
       home_score = 0, away_score = 0
     where division_id = '${division}' and playoff_series_id is not null;`;

  for (const [who, user] of [['a scorer', ids.scorer], ['another league', ids.organizerB]] as const) {
    test(`${who} cannot decide or regenerate`, async () => {
      for (const sql of [
        `select public.decide_series(id, home_team_id, 'x') from public.playoff_series
           where division_id = '${division}' and round = 1`,
        `select public.regenerate_playoffs('${division}')`,
      ]) {
        await as(
          db,
          user,
          async (run) => {
            // Another league does not even see the series.
            const result = run(sql);
            if (user === ids.organizerB && sql.includes('decide')) {
              assert.equal((await result).rows.length, 0);
            } else await assert.rejects(result, /not allowed/);
          },
          setup(),
        );
      }
    });
  }

  test('the unchecked versions are not reachable', async () => {
    await organizer(league(4), async (run) => {
      await assert.rejects(
        run(`select private.generate_playoffs('${division}', '{}', true)`),
        /permission denied/,
      );
    });
  });
});
