// The platform administrator, and what a disabled account can no longer do.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids, type Run } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});
after(() => db.close());

const rows = async <T = Record<string, unknown>>(run: Run, sql: string) =>
  (await run<T>(sql)).rows;

const disable = (user: string) => `update public.profiles set disabled_at = now()
  where id = '${user}'`;

const adminCalls = [
  `select * from public.admin_users()`,
  `select * from public.admin_leagues()`,
  `select public.admin_set_user_disabled('${ids.scorer}', true)`,
  `select public.admin_delete_user('${ids.scorer}', '{}')`,
  `select public.admin_delete_league('${ids.orgA}')`,
  `select public.admin_set_subscription('${ids.orgA}', 12)`,
];

describe('the administrator', () => {
  test('nobody else can call the administration functions', async () => {
    for (const user of [ids.organizerA, ids.scorer, null]) {
      for (const sql of adminCalls) {
        await as(db, user, async (run) => {
          await assert.rejects(run(sql), /not allowed|permission denied/);
        });
      }
    }
  });

  test('a disabled administrator loses the role', async () => {
    await as(
      db,
      ids.admin,
      async (run) => {
        await assert.rejects(run(adminCalls[0]!), /not allowed/);
      },
      disable(ids.admin),
    );
  });

  test('lists every account and league', async () => {
    await as(db, ids.admin, async (run) => {
      assert.equal((await rows(run, adminCalls[0]!)).length, 5);
      assert.equal((await rows(run, adminCalls[1]!)).length, 2);
      const found = await rows<{ email: string }>(run, `select * from public.admin_users('ORGANIZER.a')`);
      assert.deepEqual(found.map((user) => user.email), ['organizer.a@example.test']);
    });
  });

  test('opens and edits any league, even an expired one', async () => {
    await as(
      db,
      ids.admin,
      async (run) => {
        const [league] = await rows(run, `select * from public.my_leagues('${ids.orgB}')`);
        assert.equal(league!.role, 'organizer');
        assert.equal(league!.writable, true);
        // "My leagues" and the home tab stay their own.
        assert.equal((await rows(run, `select * from public.my_leagues()`)).length, 0);
        assert.equal((await rows(run, `select * from public.match_list()`)).length, 0);
        assert.ok((await rows(run, `select * from public.match_list('${ids.orgB}')`)).length > 0);
        const gone = await rows(run, `delete from public.competitions
          where organization_id = '${ids.orgB}' returning id`);
        assert.equal(gone.length, 1);
      },
      `update public.subscriptions set status = 'expired' where organization_id = '${ids.orgB}'`,
    );
  });

  test('gives the league to another organizer', async () => {
    await as(db, ids.admin, async (run) => {
      await run(`select public.transfer_league('${ids.orgA}', '${ids.scorer}')`);
      const found = await rows(run, `select user_id from public.memberships
        where organization_id = '${ids.orgA}' and role = 'organizer'`);
      assert.deepEqual(found, [{ user_id: ids.scorer }]);
    });
  });

  test('deletes a league with everything in it, and only that one', async () => {
    await as(db, ids.admin, async (run) => {
      await run(`select public.admin_delete_league('${ids.orgA}')`);
      const left = await rows(run, `select organization_id from public.admin_leagues()`);
      assert.deepEqual(left, [{ organization_id: ids.orgB }]);
    });
  });

  test('activates and ends a subscription', async () => {
    await as(db, ids.admin, async (run) => {
      await run(`select public.admin_set_subscription('${ids.orgB}', 12)`);
      const [active] = await rows(run, `select status, current_period_end > now() + interval
        '11 months' as long from public.subscriptions where organization_id = '${ids.orgB}'`);
      assert.deepEqual(active, { status: 'active', long: true });
      await run(`select public.admin_set_subscription('${ids.orgB}', 0)`);
      const [ended] = await rows(run, `select status from public.subscriptions
        where organization_id = '${ids.orgB}'`);
      assert.equal(ended!.status, 'expired');
    });
  });

  test('disables an account and enables it again', async () => {
    await as(db, ids.admin, async (run) => {
      await run(`select public.admin_set_user_disabled('${ids.scorer}', true)`);
      const state = async () =>
        (await rows(run, `select disabled from public.admin_users('scorer@')
          where user_id = '${ids.scorer}'`))[0]!.disabled;
      assert.equal(await state(), true);
      await run(`select public.admin_set_user_disabled('${ids.scorer}', false)`);
      assert.equal(await state(), false);
    });
  });

  test('deletes an account, naming the leagues that go with it', async () => {
    await as(db, ids.admin, async (run) => {
      await run(`select public.admin_delete_user('${ids.organizerA}', '{${ids.orgA}}')`);
      assert.equal((await rows(run, `select * from public.admin_users()`)).length, 4);
      assert.equal((await rows(run, `select * from public.admin_leagues()`)).length, 1);
    });
  });

  test('deletes a scorer who captured matches, keeping the league', async () => {
    await as(db, ids.admin, async (run) => {
      await run(`select public.admin_delete_user('${ids.scorer}', '{}')`);
      assert.equal((await rows(run, `select * from public.admin_leagues()`)).length, 2);
    });
  });

  test('not without naming them', async () => {
    await as(db, ids.admin, async (run) => {
      await assert.rejects(
        run(`select public.admin_delete_user('${ids.organizerA}', '{}')`),
        /leagues changed/,
      );
    });
  });

  test('cannot disable or delete an administrator', async () => {
    for (const sql of [
      `select public.admin_set_user_disabled('${ids.admin}', true)`,
      `select public.admin_delete_user('${ids.admin}', '{}')`,
    ]) {
      await as(db, ids.admin, async (run) => {
        await assert.rejects(run(sql), /not allowed/);
      });
    }
  });
});

describe('a disabled account', () => {
  test('sees and changes nothing of its league', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        assert.equal((await rows(run, `select * from public.my_leagues()`)).length, 0);
        assert.equal((await rows(run, `select * from public.match_list('${ids.orgA}')`)).length, 0);
        assert.equal((await rows(run, `select * from public.teams`)).length, 0);
        const gone = await rows(run, `delete from public.competitions returning id`);
        assert.equal(gone.length, 0);
        assert.deepEqual((await rows(run, `select public.my_account() as me`))[0]!.me, {
          admin: false,
          disabled: true,
          pending: false,
        });
      },
      disable(ids.organizerA),
    );
  });

  test('cannot create a league', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await assert.rejects(
          run(`select public.create_organization('Otra', 'otra-liga')`),
          /account disabled/,
        );
      },
      disable(ids.organizerA),
    );
  });
});
