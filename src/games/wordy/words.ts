import guesses from './guesses.txt?raw';

/** Whether a guess may be `word`. The page asks too, and sends no other. The list as it is built has
 * one line for all that begin with the same two letters: those two, and then the end of each. */
export const isGuess = (word: string) =>
  /^[a-z]{5}$/.test(word) &&
  new RegExp(`^${word.slice(0, 2)}(...)*${word.slice(2)}`, 'm').test(guesses);
