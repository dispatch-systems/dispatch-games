import type { Daily } from '../daily.ts';
import { shuffled } from '../chance.ts';
import { Refused } from '../refused.ts';
import {
  GROUPS,
  groupOf,
  guess,
  mistakes,
  oneAway,
  points,
  type Guess,
  type Play,
} from './rules.ts';

type Group = { title: string; words: string[] };
/** The groups from the easiest, and the order their sixteen tiles are laid out in. */
type Day = { groups: Group[]; order: number[] };

/** The player's day. A tile is named by its place in the layout, which says nothing of its
 * group, and a group comes once it is found or the day is over. */
export interface CategoriesBoard {
  tiles: string[];
  turn: number;
  mistakes: number;
  oneAway: boolean;
  lastGuess: number[] | null;
  groups: { title: string; level: number; tiles: number[]; solved: boolean }[];
  /** The groups each guess took its tiles from, once the day is over. */
  history: number[][] | null;
}
/** What a player has done over every day: boards solved, without a mistake, and starting with
 * the hardest group. */
export type CategoriesTotals = { solved: number; perfect: number; hardestFirst: number };

export const categories: Daily<Day, Play> = {
  most: 100,
  often: true,
  once: true,
  async draw(from) {
    const [puzzle] = await from.least(1);
    const order = shuffled(Array.from({ length: GROUPS * GROUPS }, (_, tile) => tile));
    return {
      day: { groups: JSON.parse(puzzle!.data) as Group[], order },
      items: [puzzle!.item],
    };
  },
  start: { guesses: [], solved: [] },
  moves: {
    guess(play, { tiles }, { order }) {
      if (!Array.isArray(tiles) || tiles.length !== GROUPS) throw new Refused('invalid_tiles');
      const meant = tiles.map((at) => (typeof at === 'number' ? order[at] : undefined));
      if (meant.includes(undefined)) throw new Refused('invalid_tiles');
      return guess(play, meant as Guess);
    },
  },
  turn: ({ guesses }) => guesses.length,
  points,
  progress: (play) => Math.max(play.solved.length, mistakes(play)) / GROUPS,
  view(play, { groups, order }): CategoriesBoard {
    const over = points(play) !== null;
    const shown = [0, 1, 2, 3].filter((level) => over && !play.solved.includes(level));
    return {
      tiles: order.map((tile) => groups[groupOf(tile)]!.words[tile % GROUPS]!),
      turn: play.guesses.length,
      mistakes: mistakes(play),
      oneAway: oneAway(play),
      lastGuess: play.guesses.at(-1)?.map((tile) => order.indexOf(tile)) ?? null,
      groups: [...play.solved, ...shown].map((level) => ({
        title: groups[level]!.title,
        level,
        solved: play.solved.includes(level),
        tiles: [0, 1, 2, 3].map((i) => order.indexOf(level * GROUPS + i)),
      })),
      history: over ? play.guesses.map((tiles) => tiles.map(groupOf)) : null,
    };
  },
  tally({ solved = 0, perfect = 0, hardestFirst = 0 }, play, points): CategoriesTotals {
    return {
      solved: solved + Number(play.solved.length === GROUPS),
      perfect: perfect + Number(points === 100),
      hardestFirst: hardestFirst + Number(play.solved[0] === GROUPS - 1),
    };
  },
};
