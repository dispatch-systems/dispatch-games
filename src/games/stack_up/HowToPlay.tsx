import { ChevronRight } from 'lucide-react';
import '../shared/guide.css';

const Crate = ({
  x,
  y,
  w = 80,
  tape = 34,
}: {
  x: number;
  y: number;
  w?: number;
  tape?: number;
}) => (
  <>
    <rect x={x} y={y} width={w} height="24" rx="2.5" fill={y % 2 ? '#d79f63' : '#cb9154'} />
    <rect x={x + tape} y={y} width="13" height="24" fill="#efc893" />
  </>
);

export function HowToPlay() {
  const press = matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click, or press Space,';
  return (
    <>
      <div className="stack-guide" role="img" aria-label="What hangs over a stack is cut off">
        <svg viewBox="0 0 120 100">
          <Crate x={10} y={74} />
          <Crate x={10} y={49} />
          <Crate x={34} y={24} />
        </svg>
        <ChevronRight size={28} />
        <svg viewBox="0 0 120 100">
          <Crate x={10} y={74} />
          <Crate x={10} y={49} />
          <Crate x={34} y={24} w={56} />
          <g opacity=".45" transform="rotate(16 108 40)">
            <rect x="96" y="32" width="24" height="24" rx="2.5" fill="#cb9154" />
          </g>
        </svg>
      </div>
      <ol className="steps-guide">
        <li>
          <h3>Drop each crate on the last</h3>
          <p>{press} to let it go. What hangs over is cut off.</p>
        </li>
        <li>
          <h3>Line them up</h3>
          <p>
            A crate is 1 point, and a perfect one 2. From the third perfect in a row they grow back.
          </p>
        </li>
        <li>
          <h3>Stay on the stack</h3>
          <p>One that misses it ends the round.</p>
        </li>
      </ol>
    </>
  );
}
