// A league can neither read nor modify another league's private data.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids } from './harness.ts';

let db: PGlite;
let orgTables: string[];

before(async () => {
  db = await createDatabase();
  const result = await db.query<{ table_name: string }>(
    `select table_name from information_schema.columns
     where table_schema = 'public' and column_name = 'organization_id' order by 1`,
  );
  orgTables = result.rows.map((r) => r.table_name);
});
after(() => db.close());

const count = async (sql: string) =>
  (await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`)).rows[0]!.n;

/** A statement must either be refused or touch no rows. */
async function assertNoEffect(user: string, sql: string) {
  await as(db, user, async (run) => {
    try {
      const result = await run(sql);
      assert.equal(result.affectedRows, 0, sql);
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
      assert.match(String(error), /permission denied|row-level security/, sql);
    }
  });
}

describe('schema', () => {
  test('every table has RLS enabled', async () => {
    assert.equal(await count(`pg_tables where schemaname = 'public' and not rowsecurity`), 0);
  });

  test('only global tables lack organization_id', async () => {
    const all = await db.query<{ tablename: string }>(
      `select tablename from pg_tables where schemaname = 'public'`,
    );
    const global = all.rows.map((r) => r.tablename).filter((t) => !orgTables.includes(t));
    assert.deepEqual(global.sort(), ['organizations', 'platform_admins', 'profiles']);
  });

  test('sample data covers every league table in both leagues', async () => {
    for (const table of orgTables) {
      for (const org of [ids.orgA, ids.orgB]) {
        const n = await count(`public.${table} where organization_id = '${org}'`);
        assert.ok(n > 0, `${table} has no rows for ${org}`);
      }
    }
  });
});

describe('cross-league isolation', () => {
  test('organizer A reads nothing from league B', async () => {
    await as(db, ids.organizerA, async (run) => {
      for (const table of orgTables) {
        const rows = await run(`select 1 from public.${table} where organization_id = '${ids.orgB}'`);
        assert.equal(rows.rows.length, 0, table);
      }
      const orgs = await run(`select id from public.organizations`);
      assert.deepEqual(orgs.rows, [{ id: ids.orgA }]);
    });
  });

  test('organizer A cannot update or delete anything in league B', async () => {
    for (const table of orgTables) {
      const where = `where organization_id = '${ids.orgB}'`;
      await assertNoEffect(ids.organizerA, `update public.${table} set organization_id = organization_id ${where}`);
      await assertNoEffect(ids.organizerA, `delete from public.${table} ${where}`);
    }
    await assertNoEffect(ids.organizerA, `update public.organizations set name = 'x' where id = '${ids.orgB}'`);
  });

  test('organizer A cannot insert into league B', async () => {
    await as(db, ids.organizerA, async (run) => {
      await assert.rejects(
        run(`insert into public.players (organization_id, first_name) values ('${ids.orgB}', 'x')`),
        /row-level security/,
      );
    });
  });

  test('a row cannot point to another league', async () => {
    await as(db, ids.organizerA, async (run) => {
      await assert.rejects(
        run(`insert into public.teams (organization_id, division_id, name)
             values ('${ids.orgA}', 'b3000000-0000-0000-0000-000000000000', 'x')`),
        /foreign key/,
      );
    });
  });

  test('a user cannot make themselves organizer', async () => {
    await assertNoEffect(ids.scorer, `update public.memberships set role = 'organizer'`);
    await assertNoEffect(
      ids.scorer,
      `insert into public.memberships values ('${ids.orgB}', '${ids.scorer}', 'organizer')`,
    );
    await assertNoEffect(ids.organizerA, `insert into public.platform_admins values ('${ids.organizerA}')`);
  });
});

describe('public access', () => {
  test('anonymous cannot read any table', async () => {
    for (const table of [...orgTables, 'organizations', 'profiles', 'platform_admins']) {
      await as(db, null, async (run) => {
        await assert.rejects(run(`select 1 from public.${table}`), /permission denied/, table);
      });
    }
  });

  test('anonymous reads one league through public functions, without private columns', async () => {
    await as(db, null, async (run) => {
      const matches = await run(`select * from public.public_matches('liga-norte')`);
      assert.equal(matches.rows.length, 3);
      assert.ok(!Object.keys(matches.rows[0]!).includes('scorer_user_id'));
      const rosters = await run(`select * from public.public_rosters('liga-norte')`);
      assert.equal(rosters.rows.length, 20);
      assert.ok(!Object.keys(rosters.rows[0]!).includes('photo_path'));
      for (const fn of ['league', 'divisions', 'teams', 'standings', 'playoffs']) {
        const result = await run(`select * from public.public_${fn}('liga-norte')`);
        assert.ok(result.rows.length > 0, fn);
      }
    });
  });

  test('player last names can be abbreviated', async () => {
    await as(
      db,
      null,
      async (run) => {
        const rows = await run<{ player_name: string }>(`select * from public.public_rosters('liga-norte')`);
        assert.ok(rows.rows.every((r) => / P\.$/.test(r.player_name)));
      },
      `update public.divisions set abbreviate_player_names = true`,
    );
  });
});
