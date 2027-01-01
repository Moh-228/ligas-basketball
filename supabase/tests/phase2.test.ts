// Leagues, invitations, account deletion, rosters and photo storage.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { deleteAccount } from '../functions/delete-account/handler.ts';
import { as, createDatabase, ids, type Run } from './harness.ts';

const newUser = '00000000-0000-0000-0000-0000000000d1';
let db: PGlite;
before(async () => {
  db = await createDatabase();
  await db.query(`insert into auth.users (id, email) values ('${newUser}', 'New.Person@example.test')`);
  // Approved: the wait for approval is covered in directory-approval.test.ts.
  await db.query(`update public.profiles set approved_at = now() where id = '${newUser}'`);
});
after(() => db.close());

/** Switches the signed-in user inside an `as` block. */
const actAs = (run: Run, user: string) =>
  run(`select set_config('request.jwt.claim.sub', '${user}', true)`);

const value = async <T>(run: Run, sql: string) =>
  (await run<{ v: T }>(sql)).rows[0]?.v as T;

const invite = (run: Run, email = 'null') =>
  value<string>(run, `select public.create_invitation('${ids.orgA}', ${email}) as v`);

const expire = `update public.subscriptions set status = 'expired' where organization_id = '${ids.orgA}'`;

describe('leagues', () => {
  test('a new user gets a readable default name', async () => {
    const rows = await db.query(`select display_name from public.profiles where id = '${newUser}'`);
    assert.deepEqual(rows.rows, [{ display_name: 'New.Person' }]);
  });

  test('the first league gets a trial, the second waits for activation', async () => {
    await as(db, newUser, async (run) => {
      await run(`select public.create_organization('Uno', 'liga-uno')`);
      await run(`select public.create_organization('Dos', 'liga-dos')`);
      const rows = await run(`select slug, role, writable from public.my_leagues() order by slug`);
      assert.deepEqual(rows.rows, [
        { slug: 'liga-dos', role: 'organizer', writable: false },
        { slug: 'liga-uno', role: 'organizer', writable: true },
      ]);
    });
  });

  test('anonymous cannot call account functions', async () => {
    await as(db, null, (run) =>
      assert.rejects(run(`select public.create_organization('X', 'liga-x')`), /permission denied/),
    );
  });
});

describe('invitations', () => {
  test('a code works once and makes a scorer of that league only', async () => {
    await as(db, ids.organizerA, async (run) => {
      const code = await invite(run);
      assert.match(code, /^[0-9A-F]{10}$/);
      await actAs(run, newUser);
      await run(`select public.accept_invitation(' ${code.toLowerCase()} ')`);
      const rows = await run(`select organization_id, role from public.my_leagues()`);
      assert.deepEqual(rows.rows, [{ organization_id: ids.orgA, role: 'scorer' }]);
      await assert.rejects(run(`select public.accept_invitation('${code}')`), /invalid invitation/);
    });
  });

  test('an invitation by email only works for that email', async () => {
    await as(db, ids.organizerA, async (run) => {
      const code = await invite(run, `'someone.else@example.test'`);
      await actAs(run, newUser);
      await assert.rejects(run(`select public.accept_invitation('${code}')`), /invalid invitation/);
    });
  });

  test('the invited email sees it and accepts without a code', async () => {
    await as(db, ids.organizerA, async (run) => {
      await invite(run, `'new.person@example.test'`);
      await actAs(run, newUser);
      const id = await value<string>(run, `select invitation_id as v from public.my_invitations()`);
      const org = await value<string>(run, `select public.accept_invitation_by_id('${id}') as v`);
      assert.equal(org, ids.orgA);
    });
  });

  test('a revoked scorer can be invited back', async () => {
    await as(db, ids.organizerA, async (run) => {
      const code = await invite(run);
      await actAs(run, ids.revokedScorer);
      await run(`select public.accept_invitation('${code}')`);
      assert.equal((await run(`select * from public.my_leagues()`)).rows.length, 1);
    });
  });

  test('only the organizer of a writable league invites', async () => {
    await as(db, ids.scorer, (run) => assert.rejects(invite(run), /not allowed/));
    await as(db, ids.organizerB, (run) => assert.rejects(invite(run), /not allowed/));
    await as(db, ids.organizerA, (run) => assert.rejects(invite(run), /not allowed/), expire);
  });

  test('codes cannot be inserted directly', async () => {
    await as(db, ids.organizerA, (run) =>
      assert.rejects(
        run(`insert into public.invitations (organization_id, code_hash, expires_at)
             values ('${ids.orgA}', 'chosen', now() + interval '1 day')`),
        /permission denied/,
      ),
    );
  });
});

describe('account deletion', () => {
  test('the preview lists only the leagues the user organizes', async () => {
    await as(db, ids.organizerA, async (run) => {
      const rows = await run(`select * from public.account_deletion_preview()`);
      assert.deepEqual(rows.rows, [
        { organization_id: ids.orgA, name: 'Liga del Norte', teams: 4, matches: 3, scorers: 1 },
      ]);
    });
  });

  test('an organizer cannot be removed while organizing', async () => {
    await assert.rejects(
      db.query(`delete from auth.users where id = '${ids.organizerA}'`),
      /transfer or delete/,
    );
  });

  test('deleting requires naming every league', async () => {
    await as(db, ids.organizerA, (run) =>
      assert.rejects(run(`select public.delete_my_leagues('{}')`), /confirm every league/),
    );
    await as(db, ids.organizerA, (run) =>
      assert.rejects(
        run(`select public.delete_my_leagues('{${ids.orgA},${ids.orgB}}')`),
        /confirm every league/,
      ),
    );
  });

  test('a league can be transferred, even when expired', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        await run(`select public.transfer_league('${ids.orgA}', '${ids.scorer}')`);
        assert.equal((await run(`select * from public.account_deletion_preview()`)).rows.length, 0);
        await actAs(run, ids.scorer);
        assert.equal((await run(`select * from public.account_deletion_preview()`)).rows.length, 1);
      },
      expire,
    );
  });

  test('cannot transfer to a revoked scorer', async () => {
    await as(db, ids.organizerA, (run) =>
      assert.rejects(
        run(`select public.transfer_league('${ids.orgA}', '${ids.revokedScorer}')`),
        /active scorer/,
      ),
    );
  });

  test('a scorer account can be deleted and its captures remain', async () => {
    const own = await createDatabase();
    await own.query(`delete from auth.users where id = '${ids.scorer}'`);
    const events = await own.query(`select created_by from public.match_events`);
    assert.deepEqual(events.rows, [{ created_by: null }, { created_by: null }]);
    await own.close();
  });

  test('the handler removes files before the user, and stops if refused', async () => {
    const calls: string[] = [];
    const deps = {
      deleteLeagues: async (leagues: string[]) => leagues,
      removeLeagueFiles: async (id: string) => void calls.push(`files ${id}`),
      deleteUser: async (id: string) => void calls.push(`user ${id}`),
    };
    await deleteAccount(deps, 'me', ['one']);
    assert.deepEqual(calls, ['files one', 'user me']);

    calls.length = 0;
    const refused = { ...deps, deleteLeagues: async () => Promise.reject(new Error('refused')) };
    await assert.rejects(deleteAccount(refused, 'me', []), /refused/);
    assert.deepEqual(calls, []);
  });
});

describe('rosters and photos', () => {
  const team = 'a6000000-0000-0000-0000-000000000001';

  test('adds a new player with a unique number', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(`select public.add_player_to_team('${team}', '00', 'Ana', 'López')`);
      assert.equal((await run(`select 1 from public.roster_entries where team_id = '${team}'`)).rows.length, 6);
      await assert.rejects(
        run(`select public.add_player_to_team('${team}', '00', 'Eva')`),
        /duplicate key/,
      );
    });
  });

  test('a scorer or another league cannot add players', async () => {
    const add = `select public.add_player_to_team('${team}', '99', 'Ana')`;
    await as(db, ids.scorer, (run) => assert.rejects(run(add), /row-level security/));
    await as(db, ids.organizerB, (run) => assert.rejects(run(add), /team not found/));
  });

  const upload = (path: string) =>
    `insert into storage.objects (bucket_id, name) values ('player-photos', '${path}')`;

  test('photos are private to each league', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(upload(`${ids.orgA}/p.jpg`));
      await actAs(run, ids.scorer);
      assert.equal((await run(`select 1 from storage.objects`)).rows.length, 1);
      await actAs(run, ids.organizerB);
      assert.equal((await run(`select 1 from storage.objects`)).rows.length, 0);
      await assert.rejects(run(upload(`${ids.orgA}/q.jpg`)), /row-level security/);
    });
  });

  test('scorers and malformed paths cannot upload', async () => {
    await as(db, ids.scorer, (run) =>
      assert.rejects(run(upload(`${ids.orgA}/p.jpg`)), /row-level security/),
    );
    await as(db, ids.organizerA, (run) =>
      assert.rejects(run(upload(`not-a-uuid/p.jpg`)), /row-level security/),
    );
  });
});
