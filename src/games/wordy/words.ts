import guesses from './guesses.txt?raw';

/** Whether a list has a word of five letters. It has a line for each, or, as the site is built, one
 * for all that begin with the same two letters: those two, and then the end of each. */
export const has = (list: string, word: string) =>
  /^[a-z]{5}$/.test(word) &&
  new RegExp(`^${word.slice(0, 2)}(...)*${word.slice(2)}`, 'm').test(list);

/** Whether a guess may be `word`. The page asks too, and sends no other. */
export const isGuess = (word: string) => has(guesses, word);
