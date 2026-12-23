import { Trophy } from 'lucide-react';
import { useState } from 'react';
import type { Given } from '../screens.ts';
import { ReportColor } from './ReportColor.tsx';
import type { HueyBoard } from './server.ts';

/** Each color as it was guessed, beside what it was. */
export function Review({ board, send }: Given<HueyBoard>) {
  const { rounds } = board;
  const best = Math.max(...rounds.map(({ points }) => points));
  const [open, setOpen] = useState(() => rounds.findIndex(({ points }) => points === best));
  return (
    <div className="palette">
      <div>
        <span>Color name</span>
        <span>Your guess</span>
        <span>Target</span>
        <span>Points</span>
      </div>
      {rounds.map(({ name, guess, target, points }, i) => (
        <button key={i} type="button" aria-pressed={i === open} onClick={() => setOpen(i)}>
          <strong>{name}</strong>
          <span className="swatches">
            {[guess, target].map((hex, side) => (
              <i key={side} style={{ backgroundColor: `#${hex}` }} />
            ))}
          </span>
          <b>
            {points === best && <Trophy size={15} aria-label="Best" />}
            {points}
          </b>
          {i === open && (
            <>
              <code>#{guess}</code>
              <code>#{target}</code>
            </>
          )}
        </button>
      ))}
      <ReportColor board={board} send={send} round={open} />
    </div>
  );
}
