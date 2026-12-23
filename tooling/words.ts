import { readFileSync } from 'node:fs';
import type { Plugin } from 'vite';

/** A sorted list of words, a line each, with those that begin with the same two letters in one
 * line: those two, and then the end of each. */
export const shorten = (list: string) =>
  list.replace(/^(..).*\n(?:\1.*\n)*/gm, (words, start: string) => {
    const ends = words.trim().split('\n');
    return `${start}${ends.map((word) => word.slice(2)).join('')}\n`;
  });

/** Builds Wordy's list of guesses in half the size, compressed too. */
export function shortWords(): Plugin {
  return {
    name: 'short-words',
    enforce: 'pre',
    load(id) {
      if (!id.endsWith('/guesses.txt?raw')) return;
      return `export default ${JSON.stringify(shorten(readFileSync(id.slice(0, -4), 'utf8')))}`;
    },
  };
}
