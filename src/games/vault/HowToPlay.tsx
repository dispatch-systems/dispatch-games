import { Attempt } from './Attempt.tsx';
import '../shared/guide.css';

/** An attempt with some of each, which is no day's. */
const EXAMPLE = { code: '2705', placed: 1, misplaced: 2 };

export const HowToPlay = () => (
  <>
    <ol className="vault-guide" aria-label="An attempt with one digit placed and two misplaced">
      <Attempt guess={EXAMPLE} />
    </ol>
    <ol className="steps-guide">
      <li>
        <h3>Find the four-digit code</h3>
        <p>No digit comes twice. You have six attempts.</p>
      </li>
      <li>
        <h3>See how near you were</h3>
        <p>Placed is a right digit in the right spot. Misplaced is a right digit in a wrong one.</p>
      </li>
      <li>
        <h3>Score up to 10 points</h3>
        <p>Each miss costs 1 and each hint costs 2.</p>
      </li>
    </ol>
  </>
);
