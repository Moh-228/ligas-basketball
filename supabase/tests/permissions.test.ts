// Roles, subscription states and data rules.
import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import type { PGlite } from '@electric-sql/pglite';
import { as, createDatabase, ids, type Run } from './harness.ts';

let db: PGlite;
before(async () => {
  db = await createDatabase();
});
after(() => db.close());

// Team 3 plays the next match; team 1 plays the finished and the unassigned ones.
const event = (match: string, team = match === ids.matchNextA ? 3 : 1) =>
  `select public.sync_events('${match}', gen_random_uuid(), jsonb_build_array(jsonb_build_object(
     'id', gen_random_uuid(), 'kind', 'score', 'points', 2,
     'team_id', 'a6000000-0000-0000-0000-00000000000${team}'))) as v`;
const sent = async (run: Run, sql: string) =>
  (await run<{ v: { applied: string[]; held: string[]; rejected: { message: string }[] } }>(sql))
    .rows[0]!.v;

const newPlayer = `insert into public.players (organization_id, first_name) values ('${ids.orgA}', 'Nuevo')`;

const subscription = (assignments: string) =>
  `update public.subscriptions set ${assignments} where organization_id = '${ids.orgA}'`;

const rejected = (run: Run, sql: string, pattern = /row-level security|permission denied/) =>
  assert.rejects(run(sql), pattern);

describe('scorer', () => {
  test('captures an assigned open match', async () => {
    await as(db, ids.scorer, async (run) => {
      assert.equal((await sent(run, event(ids.matchNextA))).applied.length, 1);
    });
  });

  test('cannot capture an unassigned match', async () => {
    await as(db, ids.scorer, (run) => rejected(run, event(ids.matchFreeA), /not allowed/));
  });

  test('what is sent to a finished match does not count', async () => {
    await as(db, ids.scorer, async (run) => {
      assert.equal((await sent(run, event(ids.matchDoneA))).held.length, 1);
    });
  });

  test('cannot manage the league', async () => {
    await as(db, ids.scorer, (run) => rejected(run, newPlayer));
  });

  test('cannot edit events, only add them', async () => {
    await as(db, ids.scorer, (run) => rejected(run, `delete from public.match_events`));
  });

  test('once revoked, reads nothing, what it sends is set aside, and captures remain', async () => {
    const revoke = `update public.memberships set status = 'revoked' where user_id = '${ids.scorer}'`;
    await as(
      db,
      ids.scorer,
      async (run) => {
        assert.equal((await run(`select 1 from public.matches`)).rows.length, 0);
        assert.equal((await sent(run, event(ids.matchNextA))).held.length, 1);
      },
      revoke,
    );
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const kept = await run(`select 1 from public.match_events where created_by = '${ids.scorer}'`);
        assert.equal(kept.rows.length, 1);
      },
      revoke,
    );
  });
});

describe('organizer', () => {
  test('changes to a finished match leave an audit entry', async () => {
    await as(db, ids.organizerA, async (run) => {
      await run(`update public.matches set scheduled_at = now() where id = '${ids.matchDoneA}'`);
      const log = await run(
        `select 1 from public.audit_log where actor_id = '${ids.organizerA}'`,
      );
      assert.equal(log.rows.length, 1);
    });
  });

  test('revokes a scorer even with an expired subscription', async () => {
    await as(
      db,
      ids.organizerA,
      async (run) => {
        const result = await run(
          `update public.memberships set status = 'revoked' where user_id = '${ids.scorer}'`,
        );
        assert.equal(result.affectedRows, 1);
      },
      subscription(`status = 'expired'`),
    );
  });
});

describe('subscription', () => {
  const writable = {
    trial: `status = 'trial', trial_ends_at = now() + interval '1 day'`,
    active: `status = 'active', current_period_end = now() + interval '1 day'`,
    'recently overdue': `status = 'active', current_period_end = now() - interval '6 days'`,
    grace: `status = 'grace', grace_ends_at = now() + interval '1 day'`,
    'cancelled but paid': `status = 'cancelled', current_period_end = now() + interval '1 day'`,
  };
  const readOnly = {
    expired: `status = 'expired'`,
    'trial over': `status = 'trial', trial_ends_at = now() - interval '1 day'`,
    'long overdue': `status = 'active', current_period_end = now() - interval '8 days'`,
    'grace over': `status = 'grace', grace_ends_at = now() - interval '1 day'`,
    'cancelled and over': `status = 'cancelled', current_period_end = now() - interval '1 day'`,
  };

  for (const [name, state] of Object.entries(writable)) {
    test(`${name}: organizer and scorer can write`, async () => {
      await as(db, ids.organizerA, async (run) => {
        assert.equal((await run(newPlayer)).affectedRows, 1);
      }, subscription(state));
      await as(db, ids.scorer, async (run) => {
        assert.equal((await sent(run, event(ids.matchNextA))).applied.length, 1);
      }, subscription(state));
    });
  }

  for (const [name, state] of Object.entries(readOnly)) {
    test(`${name}: read only, nothing deleted, public still sees results`, async () => {
      await as(db, ids.organizerA, async (run) => {
        assert.equal((await run(`select 1 from public.matches`)).rows.length, 3);
        await rejected(run, newPlayer);
      }, subscription(state));
      await as(db, ids.scorer, async (run) => {
        assert.equal((await sent(run, event(ids.matchNextA))).held.length, 1);
      }, subscription(state));
      await as(db, null, async (run) => {
        assert.equal((await run(`select * from public.public_matches('liga-norte')`)).rows.length, 3);
      }, subscription(state));
    });
  }

  test('organizer cannot activate their own subscription', async () => {
    await as(db, ids.organizerA, async (run) => {
      const result = await run(subscription(`status = 'active'`));
      assert.equal(result.affectedRows, 0);
    }, subscription(`status = 'expired'`));
  });

  test('platform admin can, and it is logged', async () => {
    await as(db, ids.admin, async (run) => {
      assert.equal((await run(subscription(`status = 'active'`))).affectedRows, 1);
      const events = await run(
        `select 1 from public.subscription_events where actor_id = '${ids.admin}'`,
      );
      assert.equal(events.rows.length, 1);
    });
  });
});

describe('data rules', () => {
  const stats = `select made_3, points from public.match_player_stats`;

  test('points come from baskets; unknown breakdown stays null', async () => {
    const full = await db.query(`${stats} where organization_id = '${ids.orgA}' and made_1 is not null limit 1`);
    assert.deepEqual(full.rows, [{ made_3: 1, points: 11 }]);
    const totalOnly = await db.query(`${stats} where organization_id = '${ids.orgA}' and made_1 is null limit 1`);
    assert.deepEqual(totalOnly.rows, [{ made_3: null, points: 6 }]);
  });

  test('a team event must belong to a team playing the match', async () => {
    // Teams 1 and 2 do not play in the next match (3 against 4).
    await as(db, ids.scorer, async (run) => {
      const result = await sent(run, event(ids.matchNextA, 1));
      assert.match(result.rejected[0]!.message, /does not play/);
    });
  });

  test('3x3 rejects 3-point baskets', async () => {
    await assert.rejects(
      db.query(`update public.match_player_stats set made_3 = 1 where organization_id = '${ids.orgB}'`),
      /3x3/,
    );
  });

  test('qualifiers that are not a power of two need byes', async () => {
    const set = (n: number, byes: boolean) =>
      `update public.divisions set playoff_qualifiers = ${n}, playoff_allow_byes = ${byes}`;
    // Only the backend writes these columns, so this checks the constraint itself.
    await db.transaction(async (tx) => {
      await tx.query(set(8, false));
      await tx.query(set(12, true));
      await tx.query(set(7, true));
      await assert.rejects(tx.query(set(6, false)), /playoff_size_needs_byes/);
      await tx.rollback();
    });
  });

  test('rules get defaults per modality', async () => {
    const rows = await db.query(
      `select modality, rules -> 'forfeit_score' as forfeit from public.competitions order by 1`,
    );
    assert.deepEqual(rows.rows, [
      { modality: '3x3', forfeit: [21, 0] },
      { modality: '5x5', forfeit: [20, 0] },
    ]);
  });

  test('a league can be deleted completely', async () => {
    await as(db, null, async () => {}, `delete from public.organizations where id = '${ids.orgB}'`);
  });
});
