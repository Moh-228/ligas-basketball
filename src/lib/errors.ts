import { t } from '../i18n/es.ts';

const network = /failed to fetch|network request failed|fetch failed/i;

const messageOf = (error: unknown) =>
  typeof error === 'object' && error !== null && 'message' in error
    ? String(error.message)
    : String(error);

export const isNetworkError = (error: unknown) => network.test(messageOf(error));

const rules: [RegExp, string][] = [
  [network, t.errors.offline],
  [/public page not found/i, t.errors.notFound],
  // Before "not allowed": a phone refusing a file says nothing about the league.
  [/read file under given url|access to the provided file/i, t.pdf.failed],
  [/compartir archivos/i, t.pdf.unavailable],
  [/error sending .*(email|mail)|email address not authorized/i, t.errors.emailNotSent],
  [/user is banned|account disabled/i, t.admin.disabledTitle],
  [/invalid invitation/i, t.errors.invitation],
  [/read only/i, t.errors.readOnly],
  [/row-level security|permission denied|not allowed/i, t.errors.forbidden],
  [/organizations_slug/i, t.errors.slugTaken],
  [/roster_entries_team_id_jersey_number/i, t.errors.numberTaken],
  [/roster_entries_division_id_player_id/i, t.errors.alreadyInDivision],
  [/cannot end tied/i, t.errors.tied],
  [/tie changed/i, t.errors.tieChanged],
  [/another phone is capturing/i, t.errors.otherPhone],
  [/captures were not sent/i, t.errors.notSent],
  [/someone else changed/i, t.errors.changed],
  [/match is closed/i, t.errors.closed],
  [/bracket already exists/i, t.errors.bracketExists],
  [/playoffs already started/i, t.errors.playoffsStarted],
  [/cannot be decided/i, t.errors.cannotDecide],
  [/playoffs blocked/i, t.errors.playoffsBlocked],
  [/match already started/i, t.errors.matchStarted],
  [/schedule already saved/i, t.errors.scheduleSaved],
  [/delete the schedule/i, t.errors.groupsLocked],
  [/scorer has no access/i, t.errors.scorerNoAccess],
  [/matches_organization_id_venue_id/i, t.errors.venueInUse],
  [/divisions_organization_id_category_id/i, t.errors.categoryInUse],
  [/duplicate key/i, t.errors.duplicate],
  [/account exists|already registered/i, t.auth.exists],
  [/invalid login credentials/i, t.errors.credentials],
  [/password should|weak password/i, t.errors.weakPassword],
  [/different from the old password/i, t.errors.samePassword],
  [/email not verified/i, t.admin.unverifiedHelp],
  [/token has expired|otp|invalid token/i, t.errors.auth],
  [/rate limit|too many/i, t.errors.rateLimit],
];

export type PlayoffChange = 'table' | 'winner' | 'teams' | 'review';

/** What the database says a change would do to the playoffs, if that is why it stopped. */
export function playoffChanges(error: unknown): PlayoffChange[] | null {
  const found = /playoffs would change: ([a-z,]+)/.exec(messageOf(error));
  return found ? (found[1]!.split(',') as PlayoffChange[]) : null;
}

/** Turns any thrown value into a message the user can act on. */
export function errorMessage(error: unknown): string {
  const text = messageOf(error);
  // The real cause shows up in the Metro terminal while developing.
  if ((globalThis as { __DEV__?: boolean }).__DEV__) console.warn('Request failed:', text);
  return rules.find(([pattern]) => pattern.test(text))?.[1] ?? t.errors.generic;
}
