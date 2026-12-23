import { difference, lab, type Lab } from './color.ts';

export const ROUNDS = 5;

/** A named color, and how many days have had it. */
export interface Shade {
  hex: string;
  name: string;
  uses: number;
}

const FAMILIAR = new Set(
  (
    'Red Blue Green Yellow Orange Purple Pink Rose Brown Grey Gray Black White Violet Gold Teal ' +
    'Cyan Lime Turquoise Lavender Mint Peach Coral'
  ).split(' '),
);
const isFamiliar = (name: string) => name.split(/\s+/).some((word) => FAMILIAR.has(word));

/** How far apart two of a day's colors are when they are far enough. */
const APART = 22;

/** Whether `a` comes before `b`, each compared from its first number on. */
function outranks(a: readonly number[], b: readonly number[]) {
  const at = a.findIndex((n, i) => n !== b[i]);
  return at >= 0 && a[at]! > b[at]!;
}

/** A day's five colors, from where `seed` starts looking for each. Uses all the least-used
 * shades before starting another lap. Prefers an explicit color clue first and an unusual name
 * last. Near the end of a lap, takes the most distinct shade left if none is far enough. */
export function pick(shades: readonly Shade[], seed: ArrayLike<number>): Shade[] {
  const fewest = shades.reduce((least, shade) => Math.min(least, shade.uses), Infinity);
  const fresh = shades.filter((shade) => shade.uses === fewest);
  if (fresh.length < ROUNDS) fresh.push(...shades.filter((shade) => shade.uses === fewest + 1));
  const chosen: { shade: Shade; at: Lab }[] = [];
  for (let round = 0; round < ROUNDS; round++) {
    const start = seed[round]! % fresh.length;
    let best: { priority: readonly number[]; index: number } | undefined;
    for (let i = 0; i < fresh.length; i++) {
      const index = (start + i) % fresh.length;
      const { hex, name, uses } = fresh[index]!;
      const at = lab(hex);
      const spread = chosen.reduce((least, c) => Math.min(least, difference(at, c.at)), APART);
      const clue = round === 0 ? isFamiliar(name) : round < ROUNDS - 1 || !isFamiliar(name);
      const priority = [-uses, spread, Number(clue)] as const;
      if (!best || outranks(priority, best.priority)) best = { priority, index };
      if (uses === fewest && spread === APART && clue) break;
    }
    if (!best) throw new Error('A day needs five colors.');
    const [shade] = fresh.splice(best.index, 1, fresh.at(-1)!);
    fresh.pop();
    chosen.push({ shade: shade!, at: lab(shade!.hex) });
  }
  return chosen.map(({ shade }) => shade);
}
