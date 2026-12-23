import { useMemo } from 'react';
import type { Point } from './cut.ts';
import { lengthOf, percent, pieces, roomiest } from './pieces.ts';
import type { SliceRound } from './server.ts';

export const path = (corners: Point[]) => corners.map((p) => p.join()).join(' ');

/** A shape's two pieces, slid apart along the cut. */
export function Pieces({
  round: { shape, line },
  labelled,
}: {
  round: Pick<SliceRound, 'shape' | 'line'>;
  labelled?: boolean;
}) {
  const made = useMemo(
    () =>
      pieces(shape, line).map((piece) => ({
        ...piece,
        label: labelled ? roomiest(piece.corners) : undefined,
      })),
    [shape, line, labelled],
  );
  const [a, b] = line;
  // Straight off the cut, which one piece slides along and the other slides against.
  const [x, y] = [(a[1] - b[1]) / lengthOf(line), (b[0] - a[0]) / lengthOf(line)];
  const along = (p: Point) => (p[0] - a[0]) * x + (p[1] - a[1]) * y > 1;
  return made.map(({ corners, share, label }, i) => {
    const by = (corners.some(along) ? 1 : -1) * (labelled ? 90 : 130);
    return (
      <g
        key={i}
        className={i ? 'piece' : 'piece off'}
        style={{ '--x': `${x * by}px`, '--y': `${y * by}px` }}
      >
        <polygon points={path(corners)} />
        {label && (
          <text x={label[0]} y={label[1] + 80}>
            {percent(share)}
          </text>
        )}
      </g>
    );
  });
}
