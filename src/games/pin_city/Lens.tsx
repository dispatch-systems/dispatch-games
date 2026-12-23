import { States } from './Map.tsx';
import type { Spot } from './place.ts';

/** The lens's middle from the finger, and from the game's edge at its nearest. */
const [HELD, EDGE] = [86, 62];
/** How far from its middle it shows, on the map. */
const REACH = 620;

/** Where a lens over a finger at `x` and `y` goes: above it, or round to its side at the top. */
export function lensAt(x: number, y: number, room: { top: number; left: number; right: number }) {
  const top = Math.max(room.top + EDGE, y - HELD);
  const aside = Math.sqrt(Math.max(0, HELD ** 2 - (y - top) ** 2));
  const end = room.right - EDGE;
  const beside = x + (x + aside > end ? -aside : aside);
  return { x: Math.min(end, Math.max(room.left + EDGE, beside)), y: top };
}

/** What is under the finger, larger. */
export const Lens = ({ spot: [x, y], at }: { spot: Spot; at: { x: number; y: number } }) => (
  <span className="lens" style={{ left: at.x, top: at.y }}>
    <svg className="land" viewBox={[x - REACH, y - REACH, 2 * REACH, 2 * REACH].join(' ')}>
      <States />
    </svg>
    <i />
  </span>
);
