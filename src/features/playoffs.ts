// What the bracket screens need to know. The bracket itself is made by the database.

/** Rounds left after this one: 0 is the final. */
export const roundsLeft = (round: number, rounds: number) => rounds - round;

/** Sizes without byes next to this one, among those the teams allow. */
export function fullSizes(qualifiers: number, teams: number): number[] {
  const sizes = [2, 4, 8, 16, 32];
  const lower = sizes.filter((size) => size < qualifiers).at(-1);
  const upper = sizes.find((size) => size > qualifiers && size <= teams);
  return [lower, upper].filter((size) => size !== undefined);
}
