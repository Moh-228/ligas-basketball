// Deleting a category or a competition from the app.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids, type Run } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});
after(() => db.close());

const category = 'a2000000-0000-0000-0000-000000000000';
const competition = 'a1000000-0000-0000-0000-000000000000';

const count = async (run: Run, table: string, org: string) =>
  (await run<{ n: number }>(`select count(*)::int as n from public.${table}
    where organization_id = '${org}'`)).rows[0]!.n;

const remove = (run: Run, table: string, id: string) =>
  run(`delete from public.${table} where id = '${id}' returning id`);

describe('deleting a competition', () => {
  test('takes its divisions, teams, matches and results with it', async () => {
    await as(db, ids.organizerA, async (run) => {
      assert.ok((await count(run, 'matches', ids.orgA)) > 0);
      assert.equal((await remove(run, 'competitions', competition)).rows.length, 1);
      for (const table of ['divisions', 'teams', 'roster_entries', 'matches', 'standings',
        'match_player_stats']) {
        assert.equal(await count(run, table, ids.orgA), 0, table);
      }
      // What is not part of the competition stays.
      assert.ok((await count(run, 'categories', ids.orgA)) > 0);
    });
  });

  test('a scorer or another league cannot', async () => {
    for (const user of [ids.scorer, ids.organizerB]) {
      await as(db, user, async (run) => {
        assert.equal((await remove(run, 'competitions', competition)).rows.length, 0);
      });
    }
  });

  test('not while the league is read only', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        assert.equal((await remove(run, 'competitions', competition)).rows.length, 0);
      },
      `update public.subscriptions set status = 'expired', current_period_end = now() - interval '1 year'
         where organization_id = '${ids.orgA}'`,
    );
  });
});

describe('deleting a category', () => {
  test('a category in use stays', async () => {
    await as(db, ids.organizerA, async (run) => {
      await assert.rejects(remove(run, 'categories', category), /foreign key/);
    });
  });

  test('an unused one goes', async () => {
    await as(db, ids.organizerA, async (run) => {
      assert.equal((await remove(run, 'competitions', competition)).rows.length, 1);
      assert.equal((await remove(run, 'categories', category)).rows.length, 1);
    });
  });
});
