import type { Given } from '../screens.ts';
import { letterMarks } from './board.ts';
import { Cell } from './Cell.tsx';
import type { WordyBoard } from './server.ts';

/** The guesses as they were made, and the word where none was it. */
export function Review({ board: { guesses, outcome, answer }, contrast }: Given<WordyBoard>) {
  const best = letterMarks(guesses);
  return (
    <div className="wordy review-words" data-contrast={contrast}>
      {guesses.map(({ word, marks }, row) => (
        <div key={row} className="row">
          {[...word].map((letter, at) => (
            <Cell
              key={at}
              letter={letter}
              mark={marks[at]}
              best={best.get(letter)}
              contrast={contrast}
            />
          ))}
        </div>
      ))}
      {outcome === 'missed' && (
        <p>
          The word was <b>{answer}</b>
        </p>
      )}
    </div>
  );
}
