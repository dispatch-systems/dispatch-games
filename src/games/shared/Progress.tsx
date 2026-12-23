import { Star } from 'lucide-react';
import './progress.css';

/** The rounds of a day. */
const ROUNDS = 5;

/** Which round it is and the points so far, each round done filled with its `fills`. */
export const Progress = ({
  round,
  points,
  fills,
}: {
  round: number;
  points: number;
  fills: string[];
}) => (
  <div className="progress">
    <div>
      Round {round} <span>/ {ROUNDS}</span>
    </div>
    <div aria-hidden="true">
      {Array.from({ length: ROUNDS }, (_, i) => (
        <i
          key={i}
          className={i === round - 1 ? 'now' : undefined}
          style={{ background: fills[i] }}
        />
      ))}
    </div>
    <div>
      <Star size={17} aria-hidden="true" />
      {points} <span>pts</span>
    </div>
  </div>
);
