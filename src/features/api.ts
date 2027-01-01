// All reads and writes of phase 2. Permissions are enforced by the database;
// screens only hide what would be refused.
import { supabase, unwrap } from '@/lib/supabase';
import type {
  AccountState,
  AdminLeague,
  AdminUser,
  HeldVersion,
  Branch,
  Category,
  Competition,
  CompetitionKind,
  CompetitionRules,
  DeletionPreview,
  Division,
  DivisionFormat,
  DivisionStats,
  GroupTeam,
  Invitation,
  League,
  Match,
  Member,
  Modality,
  PendingInvitation,
  Player,
  PlayoffOptions,
  PlayoffPlan,
  Playoffs,
  RosterEntry,
  StandingRow,
  Sheet,
  SheetClaim,
  Standings,
  Tiebreaker,
  Subscription,
  Team,
  Venue,
} from './types';
import type { PlannedMatch } from './schedule';
import type { SheetEvent } from './scoresheet';
import type { SyncResult } from '@/lib/eventQueue';
import type {
  DirectoryLeague,
  PublicDivision,
  PublicLeader,
  PublicMatchDetail,
  PublicMatch,
  PublicPlayer,
  PublicSeries,
  PublicTeam,
} from './publicView';

export const myLeagues = async () => unwrap<League[]>(await supabase.rpc('my_leagues'));

export async function getLeague(id: string) {
  let league = (await myLeagues()).find((item) => item.organization_id === id);
  // A platform admin opens leagues they do not belong to.
  league ??= unwrap<League[]>(await supabase.rpc('my_leagues', { league: id }))[0];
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

// Venues, groups and matches ------------------------------------------------------

export const listVenues = async (org: string) =>
  unwrap<Venue[]>(
    await supabase.from('venues').select('id, name').eq('organization_id', org).order('name'),
  );

export async function createVenue(org: string, name: string) {
  unwrap(await supabase.from('venues').insert({ organization_id: org, name }));
}

// Fails while a division uses it.
export async function deleteCategory(id: string) {
  unwrap(await supabase.from('categories').delete().eq('id', id).select('id').single());
}

// Takes its divisions, teams, matches, results and statistics with it.
export async function deleteCompetition(id: string) {
  unwrap(await supabase.from('competitions').delete().eq('id', id).select('id').single());
}

export async function deleteVenue(id: string) {
  unwrap(await supabase.from('venues').delete().eq('id', id).select('id').single());
}

export const listGroupTeams = async (division: string) =>
  unwrap<GroupTeam[]>(
    (await supabase
      .from('group_teams')
      .select('team_id, groups(name)')
      .eq('division_id', division)) as never,
  );

export async function saveGroups(division: string, groups: string[][]) {
  unwrap(await supabase.rpc('save_groups', { division, team_groups: groups }));
}

export const listMatches = async (filter: { org?: string; division?: string; match?: string } = {}) =>
  unwrap<Match[]>(await supabase.rpc('match_list', filter));

export async function saveSchedule(
  division: string,
  matches: PlannedMatch[],
  replaceExisting: boolean,
) {
  unwrap(
    await supabase.rpc('save_schedule', {
      division,
      items: matches,
      replace_existing: replaceExisting,
    }),
  );
}

export interface MatchInput {
  id: string | null;
  division: string;
  round: number | null;
  home: string;
  away: string;
  venue: string | null;
  date: string | null;
  time: string | null;
  scorer: string | null;
}

export async function saveMatch(match: MatchInput) {
  unwrap(
    await supabase.rpc('save_match', {
      division: match.division,
      match: match.id,
      round: match.round,
      home: match.home,
      away: match.away,
      venue: match.venue,
      day: match.date,
      hour: match.time,
      scorer: match.scorer,
    }),
  );
}

export async function moveRound(division: string, round: number, date: string) {
  unwrap(await supabase.rpc('move_round', { division, round_number: round, new_day: date }));
}

export async function deleteMatch(id: string) {
  // Fails when nothing was deleted, e.g. the match already has captures.
  unwrap(await supabase.from('matches').delete().eq('id', id).select('id').single());
}

export async function forfeitMatch(match: string, homeAbsent: boolean, awayAbsent: boolean) {
  unwrap(
    await supabase.rpc('forfeit_match', {
      match,
      home_absent: homeAbsent,
      away_absent: awayAbsent,
    }),
  );
}

// "confirmed": the person accepted what the change does to the playoffs.
export async function cancelForfeit(match: string, confirmed: boolean) {
  unwrap(await supabase.rpc('cancel_forfeit', { match, confirmed }));
}

// Scoresheet ----------------------------------------------------------------------

export const openSheet = async (match: string, device: string, takeOver = false) =>
  unwrap<SheetClaim>(await supabase.rpc('open_sheet', { match, device, take_over: takeOver }));

export const getSheet = async (match: string) =>
  unwrap<Sheet>(await supabase.rpc('get_sheet', { match }));

export async function saveAttendance(match: string, device: string, players: string[]) {
  unwrap(await supabase.rpc('save_attendance', { match, device, players }));
}

export const syncEvents = async (match: string, device: string, items: SheetEvent[]) =>
  unwrap<SyncResult>(await supabase.rpc('sync_events', { match, device, items }));

export async function finishMatch(match: string, device: string, expected: string[]) {
  unwrap(await supabase.rpc('finish_match', { match, device, expected }));
}

export async function correctMatch(
  match: string,
  revision: number,
  items: SheetEvent[],
  reason: string,
  confirmed: boolean,
) {
  unwrap(
    await supabase.rpc('correct_match', {
      match,
      expected_revision: revision,
      items,
      reason,
      confirmed,
    }),
  );
}

export async function changeToForfeit(
  match: string,
  revision: number,
  homeAbsent: boolean,
  awayAbsent: boolean,
  reason: string,
  confirmed: boolean,
) {
  unwrap(
    await supabase.rpc('change_to_forfeit', {
      match,
      expected_revision: revision,
      home_absent: homeAbsent,
      away_absent: awayAbsent,
      reason,
      confirmed,
    }),
  );
}

/** Matches with captures waiting for the organizer. */
export const heldMatches = async () =>
  unwrap<{ match_id: string }[]>(
    await supabase.from('match_events').select('match_id').eq('state', 'held'),
  ).map((row) => row.match_id);

export const getHeld = async (match: string) =>
  unwrap<HeldVersion[]>(await supabase.rpc('get_held', { match }));

export async function resolveHeld(
  match: string,
  from: string,
  useIt: boolean,
  device: string,
  confirmed: boolean,
) {
  unwrap(
    await supabase.rpc('resolve_held', {
      match,
      held_device: from,
      use_it: useIt,
      device,
      confirmed,
    }),
  );
}

// Standings -----------------------------------------------------------------------

export const getStandings = async (division: string) =>
  unwrap<Standings>(await supabase.rpc('get_standings', { division }));

export async function setTiebreakers(division: string, tiebreakers: Tiebreaker[]) {
  unwrap(
    await supabase.from('divisions').update({ tiebreakers }).eq('id', division).select('id').single(),
  );
}

export async function setTieOrder(division: string, teams: string[]) {
  unwrap(await supabase.rpc('set_tie_order', { division, teams }));
}

export async function clearTieOrder(division: string, team: string) {
  unwrap(await supabase.rpc('clear_tie_order', { division, team }));
}

export const getPlayerStats = async (division: string) =>
  unwrap<DivisionStats>(await supabase.rpc('get_player_stats', { division }));

export async function correctAttendance(
  match: string,
  revision: number,
  players: string[],
  reason: string,
) {
  unwrap(
    await supabase.rpc('correct_attendance', {
      match,
      expected_revision: revision,
      players,
      reason,
    }),
  );
}

// Playoffs -------------------------------------------------------------------------

export const getPlayoffs = async (division: string) =>
  unwrap<Playoffs>(await supabase.rpc('get_playoffs', { division }));

export const previewPlayoffs = async (division: string, options: PlayoffOptions) =>
  unwrap<PlayoffPlan>(await supabase.rpc('preview_playoffs', { division, options }));

export async function generatePlayoffs(
  division: string,
  options: PlayoffOptions,
  confirmMissing: boolean,
) {
  unwrap(
    await supabase.rpc('generate_playoffs', {
      division,
      options,
      confirm_missing: confirmMissing,
    }),
  );
}

export async function regeneratePlayoffs(division: string) {
  unwrap(await supabase.rpc('regenerate_playoffs', { division }));
}

export async function decideSeries(
  series: string,
  team: string,
  reason: string,
  confirmed: boolean,
) {
  unwrap(await supabase.rpc('decide_series', { series, team, reason, confirmed }));
}

export async function deletePlayoffs(division: string) {
  unwrap(await supabase.rpc('delete_playoffs', { division }));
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

// Administration -----------------------------------------------------------------

export const myAccount = async () => unwrap<AccountState>(await supabase.rpc('my_account'));

export const adminUsers = async (search: string) =>
  unwrap<AdminUser[]>(await supabase.rpc('admin_users', { search }));

export const adminLeagues = async (search: string) =>
  unwrap<AdminLeague[]>(await supabase.rpc('admin_leagues', { search }));

export async function approveUser(target: string) {
  unwrap(await supabase.rpc('admin_approve_user', { target }));
}

export async function setUserDisabled(target: string, disabled: boolean) {
  unwrap(await supabase.rpc('admin_set_user_disabled', { target, disabled }));
}

// Storage files are not deleted with the rows that name them.
async function removeLeaguePhotos(org: string) {
  // Removing shrinks the folder, so always read the first page again.
  for (;;) {
    const files = unwrap(await photos().list(org, { limit: 100 }));
    if (files.length === 0) return;
    const removed = unwrap(await photos().remove(files.map((file) => `${org}/${file.name}`)));
    if (removed.length === 0) throw new Error('could not remove files');
  }
}

export async function adminDeleteLeague(org: string) {
  await removeLeaguePhotos(org);
  unwrap(await supabase.rpc('admin_delete_league', { org }));
}

export async function adminDeleteUser(target: string, leagueIds: string[]) {
  for (const id of leagueIds) await removeLeaguePhotos(id);
  unwrap(await supabase.rpc('admin_delete_user', { target, league_ids: leagueIds }));
}

/** 0 months ends the subscription now. */
export async function setSubscription(org: string, months: number) {
  unwrap(await supabase.rpc('admin_set_subscription', { org, months }));
}

// The public view: no session, only the functions that return safe columns. Lists
// are filtered per division so a large league never passes the server's row limit.

export const publicDirectory = async (search: string) =>
  unwrap<DirectoryLeague[]>(await supabase.rpc('public_directory', { search }));

export const publicMatch = async (slug: string, match: string) =>
  unwrap<PublicMatchDetail | null>(
    await supabase.rpc('public_match', { league_slug: slug, match }),
  );

export const publicLeague = async (slug: string) =>
  unwrap<{ name: string; timezone: string }[]>(
    await supabase.rpc('public_league', { league_slug: slug }),
  )[0];

export const publicDivisions = async (slug: string) =>
  unwrap<PublicDivision[]>(await supabase.rpc('public_divisions', { league_slug: slug }));

export async function publicDivision(slug: string, division: string) {
  const args = { league_slug: slug };
  const [divisions, teams, matches, standings, series, leaders] = await Promise.all([
    publicDivisions(slug),
    supabase.rpc('public_teams', args).eq('division_id', division),
    supabase.rpc('public_matches', args).eq('division_id', division),
    supabase.rpc('public_standings', args).eq('division_id', division),
    supabase.rpc('public_playoffs', args).eq('division_id', division),
    supabase.rpc('public_leaders', args).eq('division_id', division),
  ]);
  const found = divisions.find((item) => item.division_id === division);
  if (!found) throw new Error('public page not found');
  return {
    division: found,
    teams: unwrap<PublicTeam[]>(teams),
    matches: unwrap<PublicMatch[]>(matches),
    standings: unwrap<Omit<StandingRow, 'name'>[]>(standings),
    series: unwrap<PublicSeries[]>(series),
    leaders: unwrap<PublicLeader[]>(leaders),
  };
}

export async function publicTeam(slug: string, team: string) {
  const args = { league_slug: slug };
  const [teams, players] = await Promise.all([
    supabase.rpc('public_teams', args).eq('team_id', team),
    supabase.rpc('public_rosters', args).eq('team_id', team),
  ]);
  const [found] = unwrap<PublicTeam[]>(teams);
  if (!found) throw new Error('public page not found');
  return {
    team: found,
    players: unwrap<PublicPlayer[]>(players),
  };
}
