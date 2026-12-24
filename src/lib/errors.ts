import { t } from '../i18n/es.ts';

const rules: [RegExp, string][] = [
  [/failed to fetch|network request failed|fetch failed/i, t.errors.offline],
  [/invalid invitation/i, t.errors.invitation],
  [/read only/i, t.errors.readOnly],
  [/row-level security|permission denied|not allowed/i, t.errors.forbidden],
  [/organizations_slug/i, t.errors.slugTaken],
  [/roster_entries_team_id_jersey_number/i, t.errors.numberTaken],
  [/roster_entries_division_id_player_id/i, t.errors.alreadyInDivision],
  [/duplicate key/i, t.errors.duplicate],
  [/token has expired|otp|invalid token/i, t.errors.auth],
  [/rate limit|too many/i, t.errors.rateLimit],
];

/** Turns any thrown value into a message the user can act on. */
export function errorMessage(error: unknown): string {
  const text =
    typeof error === 'object' && error !== null && 'message' in error
      ? String(error.message)
      : String(error);
  return rules.find(([pattern]) => pattern.test(text))?.[1] ?? t.errors.generic;
}
