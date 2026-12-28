// What someone without an account can see.
import assert from 'node:assert/strict';
import { before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});

const private_ = ['organization_id', 'scorer_user_id', 'photo_path', 'last_name', 'email'];
const lists = ['divisions', 'teams', 'rosters', 'matches', 'standings', 'playoffs', 'leaders'];

describe('public view', () => {
  test('no list carries private columns', async () => {
    await as(db, null, async (run) => {
      for (const fn of lists) {
        const result = await run(`select * from public.public_${fn}('liga-norte')`);
        const columns = result.fields.map((field) => field.name);
        assert.deepEqual(columns.filter((name) => private_.includes(name)), [], fn);
      }
    });
  });

  test('one league never shows rows of another', async () => {
    await as(db, null, async (run) => {
      const divisions = async (slug: string) =>
        (await run<{ division_id: string }>(`select division_id from public.public_divisions('${slug}')`))
          .rows.map((row) => row.division_id);
      const north = await divisions('liga-norte');
      for (const fn of ['teams', 'matches', 'standings', 'playoffs', 'leaders']) {
        const rows = (
          await run<{ division_id: string }>(`select division_id from public.public_${fn}('liga-norte')`)
        ).rows;
        assert.ok(rows.every((row) => north.includes(row.division_id)), fn);
      }
      assert.equal((await run(`select * from public.public_league('no-existe')`)).rows.length, 0);
      assert.equal((await run(`select * from public.public_matches('no-existe')`)).rows.length, 0);
    });
  });

  test('matches say their local day and playoff stage', async () => {
    await as(db, null, async (run) => {
      const rows = (
        await run<{ local_date: string | null; series_id: string | null; series_rounds: number | null }>(
          `select * from public.public_matches('liga-norte')`,
        )
      ).rows;
      assert.ok(rows.some((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.local_date ?? '')));
      assert.ok(rows.every((row) => (row.series_id === null) === (row.series_rounds === null)));
    });
  });

  test('new divisions abbreviate last names', async () => {
    const result = await db.query<{ column_default: string }>(
      `select column_default from information_schema.columns
       where table_name = 'divisions' and column_name = 'abbreviate_player_names'`,
    );
    assert.equal(result.rows[0]!.column_default, 'true');
  });
});
