// All reads and writes of phase 2. Permissions are enforced by the database;
// screens only hide what would be refused.
import { supabase, unwrap } from '@/lib/supabase';
import type {
  Branch,
  Category,
  Competition,
  CompetitionKind,
  CompetitionRules,
  DeletionPreview,
  Division,
  DivisionFormat,
  Invitation,
  League,
  Member,
  Modality,
  PendingInvitation,
  Player,
  RosterEntry,
  Subscription,
  Team,
} from './types';

export const myLeagues = async () => unwrap<League[]>(await supabase.rpc('my_leagues'));

export async function getLeague(id: string) {
  const league = (await myLeagues()).find((item) => item.organization_id === id);
  // A revoked scorer no longer finds the league.
  if (!league) throw new Error('not allowed');
  return league;
}

export const myInvitations = async () =>
  unwrap<PendingInvitation[]>(await supabase.rpc('my_invitations'));

export const createLeague = async (name: string, slug: string) =>
  unwrap<string>(
    await supabase.rpc('create_organization', { league_name: name, league_slug: slug }),
  );

export const acceptCode = async (code: string) =>
  unwrap<string>(await supabase.rpc('accept_invitation', { code }));

export const acceptInvitation = async (id: string) =>
  unwrap<string>(await supabase.rpc('accept_invitation_by_id', { invitation: id }));

export const getSubscription = async (org: string) =>
  unwrap<Subscription | null>(
    await supabase
      .from('subscriptions')
      .select('status, trial_ends_at, current_period_end, grace_ends_at')
      .eq('organization_id', org)
      .maybeSingle(),
  );

// Competitions ----------------------------------------------------------------

export const listCompetitions = async (org: string) =>
  unwrap<Competition[]>(
    await supabase
      .from('competitions')
      .select('id, organization_id, name, kind, modality, rules')
      .eq('organization_id', org)
      .order('created_at', { ascending: false }),
  );

export const getCompetition = async (id: string) =>
  unwrap<Competition>(
    await supabase
      .from('competitions')
      .select('id, organization_id, name, kind, modality, rules')
      .eq('id', id)
      .single(),
  );

export async function createCompetition(
  org: string,
  name: string,
  kind: CompetitionKind,
  modality: Modality,
) {
  unwrap(await supabase.from('competitions').insert({ organization_id: org, name, kind, modality }));
}

export async function updateRules(id: string, rules: CompetitionRules) {
  unwrap(await supabase.from('competitions').update({ rules }).eq('id', id).select('id').single());
}

export const listCategories = async (org: string) =>
  unwrap<Category[]>(
    await supabase.from('categories').select('id, name').eq('organization_id', org).order('name'),
  );

export async function createCategory(org: string, name: string) {
  unwrap(await supabase.from('categories').insert({ organization_id: org, name }));
}

const divisionColumns =
  'id, organization_id, competition_id, branch, format, abbreviate_player_names, categories(name)';

export const listDivisions = async (competition: string) =>
  unwrap<Division[]>(
    (await supabase
      .from('divisions')
      .select(divisionColumns)
      .eq('competition_id', competition)) as never,
  );

export const getDivision = async (id: string) =>
  unwrap<Division>(
    (await supabase.from('divisions').select(divisionColumns).eq('id', id).single()) as never,
  );

export async function createDivision(
  competition: Competition,
  category: string,
  branch: Branch,
  format: DivisionFormat,
) {
  unwrap(
    await supabase.from('divisions').insert({
      organization_id: competition.organization_id,
      competition_id: competition.id,
      category_id: category,
      branch,
      format,
    }),
  );
}

export async function setAbbreviateNames(division: string, value: boolean) {
  unwrap(
    await supabase
      .from('divisions')
      .update({ abbreviate_player_names: value })
      .eq('id', division)
      .select('id')
      .single(),
  );
}

// Teams and players -------------------------------------------------------------

export const listTeams = async (division: string) =>
  unwrap<Team[]>(
    await supabase
      .from('teams')
      .select('id, organization_id, division_id, name')
      .eq('division_id', division)
      .order('name'),
  );

export const getTeam = async (id: string) =>
  unwrap<Team>(
    await supabase
      .from('teams')
      .select('id, organization_id, division_id, name')
      .eq('id', id)
      .single(),
  );

export async function createTeam(division: Division, name: string) {
  unwrap(
    await supabase
      .from('teams')
      .insert({ organization_id: division.organization_id, division_id: division.id, name }),
  );
}

export const listRoster = async (team: string) =>
  unwrap<RosterEntry[]>(
    (await supabase
      .from('roster_entries')
      .select('id, jersey_number, players(id, first_name, last_name, photo_path)')
      .eq('team_id', team)
      .eq('active', true)) as never,
  );

export const listPlayers = async (org: string) =>
  unwrap<Player[]>(
    await supabase
      .from('players')
      .select('id, first_name, last_name, photo_path')
      .eq('organization_id', org)
      .order('first_name'),
  );

export async function addPlayer(
  team: string,
  jersey: string,
  player: { existing: string } | { firstName: string; lastName: string },
) {
  unwrap(
    await supabase.rpc('add_player_to_team', {
      team,
      jersey,
      ...('existing' in player
        ? { existing_player: player.existing }
        : { first_name: player.firstName, last_name: player.lastName }),
    }),
  );
}

export async function removeFromTeam(entry: string) {
  unwrap(
    await supabase
      .from('roster_entries')
      .update({ active: false })
      .eq('id', entry)
      .select('id')
      .single(),
  );
}

const photos = () => supabase.storage.from('player-photos');

export async function uploadPhoto(org: string, player: string, uri: string, mimeType: string) {
  // One file per player, so replacing a photo leaves nothing behind.
  const path = `${org}/${player}`;
  const bytes = await (await fetch(uri)).arrayBuffer();
  unwrap(await photos().upload(path, bytes, { contentType: mimeType, upsert: true }));
  unwrap(
    await supabase.from('players').update({ photo_path: path }).eq('id', player).select('id').single(),
  );
}

export async function photoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const signed = unwrap(await photos().createSignedUrls(paths, 3600));
  return Object.fromEntries(
    signed.flatMap((item) => (item.path && item.signedUrl ? [[item.path, item.signedUrl]] : [])),
  );
}

// Scorers -----------------------------------------------------------------------

export const listMembers = async (org: string) =>
  unwrap<Member[]>(
    (await supabase
      .from('memberships')
      .select('user_id, role, status, profiles(display_name)')
      .eq('organization_id', org)) as never,
  );

export const listInvitations = async (org: string) =>
  unwrap<Invitation[]>(
    await supabase
      .from('invitations')
      .select('id, email, expires_at')
      .eq('organization_id', org)
      .is('accepted_at', null)
      .gt('expires_at', new Date().toISOString())
      .order('expires_at'),
  );

export const createInvitation = async (org: string, email: string) =>
  unwrap<string>(
    await supabase.rpc('create_invitation', { org, invitee_email: email.trim() || null }),
  );

export async function deleteInvitation(id: string) {
  unwrap(await supabase.from('invitations').delete().eq('id', id));
}

export async function revokeScorer(org: string, user: string) {
  unwrap(
    await supabase
      .from('memberships')
      .update({ status: 'revoked' })
      .eq('organization_id', org)
      .eq('user_id', user)
      .select('user_id')
      .single(),
  );
}

// Account -------------------------------------------------------------------------

export const getDisplayName = async (user: string) =>
  unwrap<{ display_name: string }>(
    await supabase.from('profiles').select('display_name').eq('id', user).single(),
  ).display_name;

export async function setDisplayName(user: string, name: string) {
  unwrap(
    await supabase.from('profiles').update({ display_name: name }).eq('id', user).select('id').single(),
  );
}

export const deletionPreview = async () =>
  unwrap<DeletionPreview[]>(await supabase.rpc('account_deletion_preview'));

export async function transferLeague(org: string, newOrganizer: string) {
  unwrap(await supabase.rpc('transfer_league', { org, new_organizer: newOrganizer }));
}

export async function deleteAccount(leagueIds: string[]) {
  const { error } = await supabase.functions.invoke('delete-account', { body: { leagueIds } });
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'local' });
}
