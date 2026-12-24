import { createClient } from 'npm:@supabase/supabase-js@2';
import { deleteAccount } from './handler.ts';

const url = Deno.env.get('SUPABASE_URL')!;
const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

const reply = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

Deno.serve(async (request: Request) => {
  if (request.method !== 'POST') return reply(405, { error: 'method_not_allowed' });

  const authorization = request.headers.get('Authorization') ?? '';
  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const admin = createClient(url, serviceKey);

  const { data: auth } = await userClient.auth.getUser(authorization.replace(/^Bearer /, ''));
  if (!auth.user) return reply(401, { error: 'not_signed_in' });

  const body = await request.json().catch(() => null);
  const leagueIds: unknown = body?.leagueIds;
  if (!Array.isArray(leagueIds) || !leagueIds.every((id) => typeof id === 'string')) {
    return reply(400, { error: 'invalid_body' });
  }

  try {
    await deleteAccount(
      {
        async deleteLeagues(ids) {
          const { data, error } = await userClient.rpc('delete_my_leagues', { league_ids: ids });
          if (error) throw error;
          return data as string[];
        },
        async removeLeagueFiles(leagueId) {
          const bucket = admin.storage.from('player-photos');
          // Removing shrinks the folder, so always read the first page again.
          for (;;) {
            const { data, error } = await bucket.list(leagueId, { limit: 100 });
            if (error) throw error;
            if (data.length === 0) return;
            const removed = await bucket.remove(data.map((file) => `${leagueId}/${file.name}`));
            if (removed.error) throw removed.error;
            if (removed.data.length === 0) throw new Error('could not remove files');
          }
        },
        async deleteUser(userId) {
          const { error } = await admin.auth.admin.deleteUser(userId);
          if (error) throw error;
        },
      },
      auth.user.id,
      leagueIds,
    );
  } catch (error) {
    console.error(error);
    return reply(409, { error: 'deletion_failed' });
  }
  return reply(200, { deleted: true });
});
