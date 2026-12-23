import { WHOLE } from './Map.tsx';
import type { Spot } from './place.ts';
import states from './states.json';

/** The lens's middle from the finger, and from the game's edge at its nearest. */
const [HELD, EDGE] = [86, 62];
/** How far from its middle it shows, on the map. */
const REACH = 620;

/** Every state in one, as a lens lights none. */
const LAND = Object.values(states).join('');

/** Where a lens over a finger at `x` and `y` goes: above it, or round to its side at the top. */
export function lensAt(x: number, y: number, room: { top: number; left: number; right: number }) {
  const top = Math.max(room.top + EDGE, y - HELD);
  const aside = Math.sqrt(Math.max(0, HELD ** 2 - (y - top) ** 2));
  const end = room.right - EDGE;
  const beside = x + (x + aside > end ? -aside : aside);
  return { x: Math.min(end, Math.max(room.left + EDGE, beside)), y: top };
}

/** What is under the finger, larger: the whole map, moved behind a hole. */
export const Lens = ({ spot: [x, y], at }: { spot: Spot; at: { x: number; y: number } }) => {
  const [left, top, across, down] = WHOLE;
  const [right, below] = [(-100 * (x - left)) / across, (-100 * (y - top)) / down];
  return (
    <span className="lens" style={{ transform: `translate(${at.x}px, ${at.y}px)` }}>
      <svg
        className="land"
        viewBox={WHOLE.join(' ')}
        style={{
          width: `${(100 * across) / (2 * REACH)}%`,
          transform: `translate(${right}%, ${below}%)`,
        }}
      >
        <path d={LAND} />
      </svg>
      <i />
    </span>
  );
};
