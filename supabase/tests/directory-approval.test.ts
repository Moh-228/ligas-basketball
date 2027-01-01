// The public directory, one match in detail, and accounts waiting for approval.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids, type Run } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});
after(() => db.close());

const newcomer = '00000000-0000-0000-0000-0000000000d1';
const signUp = (confirmed = 'now()') => `insert into auth.users
  (id, email, email_confirmed_at, raw_user_meta_data)
  values ('${newcomer}', 'new@example.test', ${confirmed}, '{"display_name":" Ana "}')`;

const rows = async <T = Record<string, unknown>>(run: Run, sql: string) =>
  (await run<T>(sql)).rows;

describe('the directory', () => {
  test('lists every league without an account, and searches it', async () => {
    await as(db, null, async (run) => {
      const all = await rows<{ slug: string }>(run, `select * from public.public_directory()`);
      assert.deepEqual(all.map((league) => league.slug), ['liga-norte', 'liga-sur']);
      const found = await rows(run, `select slug from public.public_directory(' del SUR ')`);
      assert.deepEqual(found, [{ slug: 'liga-sur' }]);
    });
  });
});

interface Detail {
  status: string;
  home_score: number;
  away_score: number;
  teams: { name: string; players: Record<string, unknown>[] }[];
}

describe('one match', () => {
  const detail = async (run: Run, slug: string, match: string) =>
    (await rows<{ m: Detail | null }>(run, `select public.public_match('${slug}', '${match}') as m`))[0]!.m;

  test('shows the score and the players of both teams', async () => {
    await as(db, null, async (run) => {
      const match = await detail(run, 'liga-norte', ids.matchDoneA);
      assert.equal(match!.status, 'finished');
      assert.equal(match!.teams.length, 2);
      assert.ok(match!.teams.every((team) => team.players.length > 0));
      const keys = Object.keys(match!.teams[0]!.players[0]!).sort();
      assert.deepEqual(keys, ['fouls', 'jersey', 'made_1', 'made_2', 'made_3', 'name', 'player_id', 'points']);
    });
  });

  test('abbreviates last names when the division says so', async () => {
    await as(
      db,
      null,
      async (run) => {
        const match = await detail(run, 'liga-norte', ids.matchDoneA);
        const names = match!.teams.flatMap((team) => team.players.map((p) => p.name as string));
        assert.ok(names.every((name) => name.endsWith(' P.')), names.join());
      },
      `update public.divisions set abbreviate_player_names = true`,
    );
  });

  test('has no stats before it is finished', async () => {
    await as(db, null, async (run) => {
      const match = await detail(run, 'liga-norte', ids.matchNextA);
      assert.deepEqual(match!.teams.map((team) => team.players), [[], []]);
    });
  });

  test('is not reachable through another league', async () => {
    await as(db, null, async (run) => {
      assert.equal(await detail(run, 'liga-sur', ids.matchDoneA), null);
    });
  });
});

describe('a new account', () => {
  test('takes its name from the form and waits for approval', async () => {
    await as(
      db,
      newcomer,
      async (run) => {
        assert.deepEqual((await rows(run, `select public.my_account() as me`))[0]!.me, {
          admin: false,
          disabled: false,
          pending: true,
        });
        assert.deepEqual(await rows(run, `select display_name from public.profiles`), [
          { display_name: 'Ana' },
        ]);
        await assert.rejects(
          run(`select public.create_organization('Nueva', 'liga-nueva')`),
          /account disabled/,
        );
      },
      signUp(),
    );
  });

  test('cannot approve itself', async () => {
    for (const sql of [
      `update public.profiles set approved_at = now() where id = '${newcomer}'`,
      `select public.admin_approve_user('${newcomer}')`,
    ]) {
      await as(db, newcomer, async (run) => assert.rejects(run(sql), /not allowed|permission denied/), signUp());
    }
  });

  test('works once the administrator approves it', async () => {
    await as(
      db,
      ids.admin,
      async (run) => {
        const [first] = await rows(run, `select user_id, pending, verified from public.admin_users()`);
        assert.deepEqual(first, { user_id: newcomer, pending: true, verified: true });
        await run(`select public.admin_approve_user('${newcomer}')`);
        await run(`select set_config('request.jwt.claim.sub', '${newcomer}', true)`);
        await run(`select public.create_organization('Nueva', 'liga-nueva')`);
        assert.equal((await rows(run, `select * from public.my_leagues()`)).length, 1);
      },
      signUp(),
    );
  });

  test('is not approved before verifying the email', async () => {
    await as(
      db,
      ids.admin,
      async (run) => {
        await assert.rejects(run(`select public.admin_approve_user('${newcomer}')`), /not verified/);
      },
      signUp('null'),
    );
  });

  test('accounts that already existed stay approved', async () => {
    await as(db, ids.organizerA, async (run) => {
      assert.equal((await rows(run, `select * from public.my_leagues()`)).length, 1);
    });
  });
});
