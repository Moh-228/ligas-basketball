// Account deletion. Kept free of Deno APIs so it can be tested in Node.

export interface DeleteAccountDeps {
  /** Runs delete_my_leagues as the signed-in user and returns the deleted ids. */
  deleteLeagues(leagueIds: string[]): Promise<string[]>;
  removeLeagueFiles(leagueId: string): Promise<void>;
  deleteUser(userId: string): Promise<void>;
}

export async function deleteAccount(
  deps: DeleteAccountDeps,
  userId: string,
  confirmedLeagueIds: string[],
): Promise<void> {
  // Refused by the database unless every organized league is confirmed.
  const deleted = await deps.deleteLeagues(confirmedLeagueIds);
  for (const leagueId of deleted) {
    await deps.removeLeagueFiles(leagueId);
  }
  await deps.deleteUser(userId);
}
