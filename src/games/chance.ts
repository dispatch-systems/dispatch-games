/** One of them, by chance no player can foresee. */
export const chance = <T>(among: readonly T[]): T =>
  among[crypto.getRandomValues(new Uint32Array(1))[0]! % among.length]!;

/** All of them, in an order nobody can foresee. */
export function shuffled<T>(among: readonly T[]): T[] {
  const rolls = crypto.getRandomValues(new Uint32Array(among.length));
  return among
    .map((each, i) => ({ each, roll: rolls[i]! }))
    .sort((a, b) => a.roll - b.roll)
    .map(({ each }) => each);
}
