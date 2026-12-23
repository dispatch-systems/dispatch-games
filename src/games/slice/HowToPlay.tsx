import { ChevronRight } from 'lucide-react';
import type { SliceRound } from './server.ts';
import { path, Pieces } from './Pieces.tsx';
import '../shared/guide.css';

/** A cut of a shape that is no day's. */
const EXAMPLE: Pick<SliceRound, 'shape' | 'line'> = {
  shape: [
    [361, 1175],
    [2878, 350],
    [3639, 2423],
    [1947, 3650],
    [678, 3100],
  ],
  line: [
    [-120, 2450],
    [4120, 1730],
  ],
};

export function HowToPlay() {
  const touch = matchMedia('(pointer: coarse)').matches;
  const [from, to] = EXAMPLE.line;
  return (
    <>
      <div className="slice slice-guide" role="img" aria-label="A shape cut into two pieces">
        <svg viewBox="0 0 4000 4000">
          <polygon className="whole" points={path(EXAMPLE.shape)} />
          <line x1={from[0]} y1={from[1]} x2={to[0]} y2={to[1]} />
          {(touch ? [to] : EXAMPLE.line).map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r={160} />
          ))}
        </svg>
        <ChevronRight size={28} />
        <svg viewBox="0 0 4000 4000">
          <Pieces round={EXAMPLE} labelled />
        </svg>
      </div>
      <ol className="steps-guide">
        <li>
          <h3>{touch ? 'Swipe across the shape' : 'Click one side, then the other'}</h3>
          <p>It is cut in a straight line {touch ? 'when you let go' : 'on the second click'}.</p>
        </li>
        <li>
          <h3>Cut off what is asked for</h3>
          <p>Each 1% you’re off costs 8 of 100 points.</p>
        </li>
      </ol>
    </>
  );
}
