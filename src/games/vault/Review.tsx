import { Lightbulb } from 'lucide-react';
import type { Given } from '../screens.ts';
import { Attempt } from './Attempt.tsx';
import type { VaultBoard } from './server.ts';

/** The attempts and the hints they took, and the code where none was it. */
export const Review = ({ board: { guesses, hints, answer } }: Given<VaultBoard>) => (
  <div className="vault-review">
    <ol>
      {guesses.map((guess) => (
        <Attempt key={guess.code} guess={guess} />
      ))}
    </ol>
    {hints.length > 0 && (
      <ul>
        {hints.map((hint) => (
          <li key={hint}>
            <Lightbulb size={18} aria-label="Hint" />
            {hint}
          </li>
        ))}
      </ul>
    )}
    {guesses.at(-1)?.code !== answer && (
      <p>
        The code was <b>{answer}</b>
      </p>
    )}
  </div>
);
