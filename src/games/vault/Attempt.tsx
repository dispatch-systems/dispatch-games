import type { VaultBoard } from './server.ts';

const PLACES = [0, 1, 2, 3];

/** A code tried and how near it was, or a row still to be tried. */
export const Attempt = ({
  guess,
  fresh,
}: {
  guess?: VaultBoard['guesses'][number];
  fresh?: boolean;
}) => (
  <li className={fresh ? 'attempt fresh' : 'attempt'} aria-hidden={!guess}>
    <span className="tiles" data-opened={guess?.placed === PLACES.length}>
      {PLACES.map((at) => (
        <b key={at}>{guess?.code[at]}</b>
      ))}
    </span>
    {guess && (
      <span className="near">
        {guess.placed > 0 && <span className="placed">{guess.placed} placed</span>}
        {guess.misplaced > 0 && <span className="misplaced">{guess.misplaced} misplaced</span>}
        {!guess.placed && !guess.misplaced && <span>No matches</span>}
      </span>
    )}
  </li>
);
