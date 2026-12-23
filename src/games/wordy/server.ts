import type { Daily } from '../daily.ts';
import { Refused } from '../refused.ts';
import guesses from './guesses.txt?raw';
import { GUESSES, marks, points, type Mark } from './rules.ts';

type Day = { word: string };
type Play = { guesses: string[] };

/** The player's day. The word comes only once it is over. */
export interface WordyBoard {
  limit: number;
  guesses: { word: string; marks: Mark[] }[];
  outcome: 'playing' | 'solved' | 'missed';
  answer: string | null;
}

/** The words a guess may be. The page knows them too, and sends no other. */
const WORDS = new Set(guesses.trim().split('\n'));

const outcome = ({ guesses }: Play, { word }: Day) => {
  if (guesses.at(-1) === word) return 'solved';
  return guesses.length >= GUESSES ? 'missed' : 'playing';
};

export const wordy: Daily<Day, Play> = {
  most: points(1),
  once: true,
  async draw(from) {
    const [word] = await from.least(1);
    return { day: { word: word!.item }, items: [word!.item] };
  },
  start: { guesses: [] },
  moves: {
    guess({ guesses }, { word }) {
      if (typeof word !== 'string' || !WORDS.has(word)) throw new Refused('not_a_word');
      return { guesses: [...guesses, word] };
    },
  },
  turn: ({ guesses }) => guesses.length,
  points(play, day) {
    const now = outcome(play, day);
    return now === 'playing' ? null : now === 'solved' ? points(play.guesses.length) : 0;
  },
  progress: ({ guesses }) => guesses.length / GUESSES,
  view(play, day): WordyBoard {
    const now = outcome(play, day);
    return {
      limit: GUESSES,
      guesses: play.guesses.map((word) => ({ word, marks: marks(day.word, word) })),
      outcome: now,
      answer: now === 'playing' ? null : day.word,
    };
  },
};
