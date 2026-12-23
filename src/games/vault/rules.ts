import type { Hint } from './hints.ts';

/** Four digits, none twice, as they are written: a code may begin with zero. */
export type Code = string;

export const LIMIT = 6;
export const HINTS = 3;

export const isCode = (text: string) => /^[0-9]{4}$/.test(text) && new Set(text).size === 4;

const DIGITS = [...'0123456789'];
/** Those codes with each digit they lack put after them. */
const longer = (codes: readonly Code[]) =>
  codes.flatMap((code) => DIGITS.filter((d) => !code.includes(d)).map((d) => code + d));
/** Every code there is. */
export const CODES: readonly Code[] = longer(longer(longer(DIGITS)));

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
