import type { Given } from '../screens.ts';
import { Rounds } from '../shared/Rounds.tsx';
import { away, Map } from './Map.tsx';
import type { PinCityBoard } from './server.ts';

/** The day's five pins on one map. */
export const Review = ({ board: { rounds } }: Given<PinCityBoard>) => (
  <div className="pin-city-review">
    <Rounds
      rounds={rounds}
      name={({ city, state, miles }) => [`${city}, ${state}`, away(miles)]}
      board={(at) => <Map rounds={rounds} shown={at} />}
      small={({ miles }) => `${miles} mi`}
    />
  </div>
);
