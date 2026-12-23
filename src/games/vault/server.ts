import type { Daily } from '../daily.ts';
import { chance } from '../chance.ts';
import { Refused } from '../refused.ts';
import { text, useful } from './hints.ts';
import { CODES, feedback, HINTS, isCode, LIMIT, points, type Code, type Play } from './rules.ts';

type Day = { code: Code };

/** The player's day. The code comes only once it is over. */
export interface VaultBoard {
  limit: number;
  hintLimit: number;
  guesses: { code: Code; placed: number; misplaced: number }[];
  hints: string[];
  answer: Code | null;
}
/** What a player has done over every day: codes found, without a hint, and in the fewest
 * guesses, and the hints they took. */
export type VaultTotals = { opened: number; withoutHints: number; best: number; hints: number };

export const vault: Daily<Day, Play> = {
  most: 10,
  draw: () => Promise.resolve({ day: { code: chance(CODES) } }),
  start: { guesses: [], hints: [] },
  moves: {
    guess(play, { code }) {
      if (typeof code !== 'string' || !isCode(code)) throw new Refused('invalid_code');
      if (play.guesses.includes(code)) throw new Refused('already_tried');
      return { ...play, guesses: [...play.guesses, code] };
    },
    hint(play, _, { code }) {
      if (play.hints.length >= HINTS) throw new Refused('no_hints');
      const hints = useful(code, play.guesses, play.hints);
      if (!hints.length) throw new Refused('one_code');
      return { ...play, hints: [...play.hints, chance(hints)] };
    },
  },
  turn: ({ guesses, hints }) => guesses.length + hints.length,
  points: (play, { code }) => points(play, code),
  progress: ({ guesses }) => guesses.length / LIMIT,
  view: (play, { code }): VaultBoard => ({
    limit: LIMIT,
    hintLimit: HINTS,
    guesses: play.guesses.map((guess) => ({ code: guess, ...feedback(code, guess) })),
    hints: play.hints.map(text),
    answer: points(play, code) === null ? null : code,
  }),
  tally({ opened = 0, withoutHints = 0, best = 0, hints = 0 }, play, points): VaultTotals {
    const found = points > 0;
    return {
      opened: opened + Number(found),
      withoutHints: withoutHints + Number(found && !play.hints.length),
      best: found ? Math.min(best || LIMIT, play.guesses.length) : best,
      hints: hints + play.hints.length,
    };
  },
};
