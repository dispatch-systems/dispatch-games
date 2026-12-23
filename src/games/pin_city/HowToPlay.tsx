import { Map } from './Map.tsx';
import type { PinCityRound } from './server.ts';
import '../shared/guide.css';

const EXAMPLE: PinCityRound = {
  city: 'Tulsa',
  state: 'Oklahoma',
  at: [4981, 3634],
  pin: [4320, 3180],
  miles: 244,
  points: 56,
};

export function HowToPlay() {
  const touch = matchMedia('(pointer: coarse)').matches;
  return (
    <>
      <div
        className="pin-city-guide"
        role="img"
        aria-label="A pin on a map, and the city it was meant for"
      >
        <Map view={[3300, 2620, 3000, 1300]} rounds={[EXAMPLE]} />
      </div>
      <ol className="steps-guide">
        <li>
          <h3>{touch ? 'Tap' : 'Click'} where you think the city is</h3>
          <p>Drag the pin to move it, then lock it in.</p>
        </li>
        <li>
          <h3>Closer is better</h3>
          <p>Within 25 miles scores 100. Every 5 miles after that costs 1 point.</p>
        </li>
      </ol>
    </>
  );
}
