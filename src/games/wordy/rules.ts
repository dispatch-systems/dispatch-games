/** A guessed letter: in its place, in the word elsewhere, or not in it. */
export type Mark = 'right' | 'elsewhere' | 'absent';

export const LETTERS = 5;
/** How many guesses a day has. */
export const GUESSES = 6;

/** How `guess` compares with `answer`, letter by letter. A letter the answer holds once is
 * marked once: in its place first, then elsewhere from the left. */
export function marks(answer: string, guess: string): Mark[] {
  const left = [...answer].filter((letter, at) => letter !== guess[at]);
  return [...guess].map((letter, at) => {
    if (letter === answer[at]) return 'right';
    const found = left.indexOf(letter);
    if (found < 0) return 'absent';
    left.splice(found, 1);
    return 'elsewhere';
  });
}

/** What a day solved in `guesses` scores: six for the first guess, down to one for the last. */
export const points = (guesses: number) => GUESSES + 1 - guesses;
