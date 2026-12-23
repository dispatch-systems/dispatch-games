import { Cell } from './Cell.tsx';
import type { Mark } from './rules.ts';

/** What each mark means, on a word of its own. */
const EXAMPLES: [word: string, at: number, mark: Mark, means: string][] = [
  ['stone', 0, 'right', 'S is in the right place.'],
  ['plant', 1, 'elsewhere', 'L is in the word, in another place.'],
  ['bakes', 2, 'absent', 'K is not in the word.'],
];

export const HowToPlay = ({ contrast }: { contrast: boolean }) => (
  <div className="wordy guide" data-contrast={contrast}>
    <p>Guess the word in six tries.</p>
    {EXAMPLES.map(([word, at, mark, means]) => (
      <div key={mark}>
        <div className="row" aria-hidden="true">
          {[...word].map((letter, i) => (
            <Cell key={i} letter={letter} mark={i === at ? mark : undefined} contrast={contrast} />
          ))}
        </div>
        <p>{means}</p>
      </div>
    ))}
  </div>
);
