import type { Shared } from '../screens.ts';
import type { Board } from '../../api.ts';
import { LETTERS, type Mark } from './rules.ts';
import type { WordyBoard } from './server.ts';

export const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'] as const;

const TOLD: Record<Mark, number> = { absent: 0, elsewhere: 1, right: 2 };

/** What is known of each guessed letter: the most any guess has told of it. */
export function letterMarks(guesses: WordyBoard['guesses']) {
  const known = new Map<string, Mark>();
  for (const { word, marks } of guesses)
    marks.forEach((mark, at) => {
      const letter = word[at]!;
      const before = known.get(letter);
      if (!before || TOLD[mark] > TOLD[before]) known.set(letter, mark);
    });
  return known;
}

/** What `typed` becomes when `key` is pressed: a letter added while there is room, or the last
 * one taken back. */
export function typing(typed: string, key: string) {
  if (key === 'Backspace') return typed.slice(0, -1);
  return /^[a-z]$/i.test(key) && typed.length < LETTERS ? typed + key.toLowerCase() : typed;
}

/** Only the marks are shared, and no letters. */
export function share(board: Board & WordyBoard, contrast: boolean): Shared {
  const { number, guesses, limit, outcome, record } = board;
  const symbols = contrast
    ? { right: '🟦', elsewhere: '🟠', absent: '➖' }
    : { right: '🟩', elsewhere: '🟨', absent: '⬛' };
  const grid = guesses.map(({ marks }) => marks.map((mark) => symbols[mark]).join('')).join('\n');
  const used = outcome === 'solved' ? guesses.length : 'X';
  return {
    text: `Wordy #${number} · ${used}/${limit}\n\n${grid}\n\n🔥 ${record.streak}-day streak`,
  };
}
