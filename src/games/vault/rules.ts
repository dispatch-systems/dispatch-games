import type { Hint } from './hints.ts';

/** Four digits, none twice, as they are written: a code may begin with zero. */
export type Code = string;

export const LIMIT = 6;
export const HINTS = 3;

export const isCode = (text: string) => /^[0-9]{4}$/.test(text) && new Set(text).size === 4;

/** Every code there is. */
export const CODES: readonly Code[] = Array.from({ length: 10_000 }, (_, i) =>
  String(i).padStart(4, '0'),
).filter(isCode);

/** How many of a guess's digits are in their place, and how many are in the code elsewhere. */
export function feedback(answer: Code, guess: Code) {
  const placed = [...guess].filter((digit, at) => digit === answer[at]).length;
  const common = [...guess].filter((digit) => answer.includes(digit)).length;
  return { placed, misplaced: common - placed };
}

/** A player's day: their guesses and the hints they paid for, each in order. */
export interface Play {
  guesses: Code[];
  hints: Hint[];
}

/** What the day scores once it is over: ten less one for each miss and two for each hint, never
 * under one, and nothing for a code never found. */
export function points({ guesses, hints }: Play, answer: Code) {
  if (guesses.at(-1) === answer) return Math.max(1, 11 - guesses.length - 2 * hints.length);
  return guesses.length === LIMIT ? 0 : null;
}
