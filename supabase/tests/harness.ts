// In-process PostgreSQL with the minimum of Supabase needed by the migrations.
import { readdirSync, readFileSync } from 'node:fs';
import { PGlite, type Results, type Transaction } from '@electric-sql/pglite';

const supabaseStub = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key, instance_id uuid, aud text, role text, email text,
    email_confirmed_at timestamptz, banned_until timestamptz, raw_user_meta_data jsonb
  );
  create table auth.sessions (id uuid primary key default gen_random_uuid(), user_id uuid);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create schema storage;
  create table storage.buckets (id text primary key, name text, public boolean);
  create table storage.objects (
    id uuid primary key default gen_random_uuid(), bucket_id text, name text
  );
  alter table storage.objects enable row level security;
  grant usage on schema storage to authenticated;
  grant all on storage.objects to authenticated;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  -- Same permissive defaults as Supabase, so the tests prove the migrations revoke them.
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;

export const ids = {
  organizerA: '00000000-0000-0000-0000-0000000000a1',
  organizerB: '00000000-0000-0000-0000-0000000000b1',
  scorer: '00000000-0000-0000-0000-0000000000c1',
  revokedScorer: '00000000-0000-0000-0000-0000000000c2',
  admin: '00000000-0000-0000-0000-0000000000f1',
  orgA: 'a0000000-0000-0000-0000-000000000000',
  orgB: 'b0000000-0000-0000-0000-000000000000',
  matchDoneA: 'a7000000-0000-0000-0000-000000000001',
  matchNextA: 'a7000000-0000-0000-0000-000000000002',
  matchFreeA: 'a7000000-0000-0000-0000-000000000003',
};

export async function createDatabase() {
  const db = new PGlite();
  await db.exec(supabaseStub);
  const migrations = new URL('../migrations/', import.meta.url);
  for (const file of readdirSync(migrations).sort()) {
    await db.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }
  await db.exec(readFileSync(new URL('../seed.sql', import.meta.url), 'utf8'));
  return db;
}

export type Run = <T = Record<string, unknown>>(sql: string) => Promise<Results<T>>;

/**
 * Runs `body` as a signed-in user (or anonymous when `user` is null) and rolls
 * everything back. `setup` runs first as superuser. A failed statement aborts
 * the transaction, so expect at most one rejection per call, as the last query.
 */
export async function as(
  db: PGlite,
  user: string | null,
  body: (run: Run) => Promise<void>,
  setup?: string,
) {
  await db.transaction(async (tx: Transaction) => {
    try {
      if (setup) await tx.exec(setup);
      await tx.query("select set_config('request.jwt.claim.sub', $1, true)", [user ?? '']);
      await tx.exec(`set local role ${user ? 'authenticated' : 'anon'}`);
      await body(<T>(sql: string) => tx.query<T>(sql));
    } finally {
      await tx.rollback();
    }
  });
}
