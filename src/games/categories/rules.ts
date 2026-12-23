import { Refused } from '../refused.ts';

/** Four tiles. A tile is its place on the board as it was written, so dividing it by four gives
 * its group, which are in order from the easiest. */
export type Guess = [number, number, number, number];

export const GROUPS = 4;
/** How many mistakes end the day. */
export const MISTAKES = 4;

export const groupOf = (tile: number) => Math.floor(tile / GROUPS);

/** A player's day: every guess, and the groups they found, each in order. */
export interface Play {
  guesses: Guess[];
  solved: number[];
}

export const mistakes = (play: Play) => play.guesses.length - play.solved.length;

/** What the day scores once it is over: 100 less 25 a mistake, or 10 for each group found. The
 * third group completes the fourth, so a miss has two at most and always scores less. */
export function points(play: Play) {
  if (play.solved.length === GROUPS) return 100 - 25 * mistakes(play);
  return mistakes(play) === MISTAKES ? 10 * play.solved.length : null;
}

/** The day after a guess. One made before, in any order, is refused and costs nothing. */
export function guess(play: Play, tiles: Guess): Play {
  if (new Set(tiles).size !== tiles.length) throw new Refused('invalid_tiles');
  if (tiles.some((tile) => play.solved.includes(groupOf(tile)))) throw new Refused('invalid_tiles');
  if (play.guesses.some((old) => tiles.every((tile) => old.includes(tile))))
    throw new Refused('already_tried');
  const guesses = [...play.guesses, tiles];
  const group = groupOf(tiles[0]);
  if (tiles.some((tile) => groupOf(tile) !== group)) return { ...play, guesses };
  const solved = [...play.solved, group];
  if (solved.length === GROUPS - 1) {
    // Once three groups are known, only one choice remains.
    const last = [0, 1, 2, 3].find((each) => !solved.includes(each))!;
    solved.push(last);
    guesses.push([0, 1, 2, 3].map((i) => last * GROUPS + i) as Guess);
  }
  return { guesses, solved };
}

/** Whether three of the last guess's four belong together. */
export function oneAway({ guesses }: Play) {
  const last = guesses.at(-1)?.map(groupOf);
  return !!last && [0, 1, 2, 3].some((g) => last.filter((each) => each === g).length === 3);
}
