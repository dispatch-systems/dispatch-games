import { Trophy } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import './rounds.css';

/** The rounds of a day once it is over: one of them large, and all of them under it. */
export function Rounds<Round extends { points: number }>({
  rounds,
  name,
  board,
  small,
}: {
  rounds: Round[];
  /** What a round was, and how it went. */
  name: (round: Round, at: number) => [what: string, how: string];
  board: (at: number) => ReactNode;
  /** What stands for one of them in the row. */
  small: (round: Round) => ReactNode;
}) {
  const best = Math.max(...rounds.map(({ points }) => points));
  const [open, setOpen] = useState(() => rounds.findIndex(({ points }) => points === best));
  const [what, how] = name(rounds[open]!, open);
  return (
    <div className="rounds">
      <header>
        <h2>{what}</h2>
        <span>{how}</span>
      </header>
      {board(open)}
      <div>
        {rounds.map((round, at) => (
          <button
            key={at}
            type="button"
            aria-pressed={at === open}
            aria-label={`Round ${at + 1}, ${name(round, at)[0]}, ${round.points} points`}
            onClick={() => setOpen(at)}
          >
            {small(round)}
            <b>
              {best > 0 && round.points === best && <Trophy size={14} aria-hidden="true" />}
              {round.points}
            </b>
          </button>
        ))}
      </div>
    </div>
  );
}
