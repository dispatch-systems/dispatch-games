import type { Daily } from '../daily.ts';
import { Refused } from '../refused.ts';
import { MAP, miles, place, score, type Spot } from './place.ts';

/** `shared`: whether another city of some size has its name, so it is asked for with its state. */
type City = { name: string; state: string; at: Spot; shared: boolean };
type Day = { cities: City[] };
type Play = { pins: Spot[] };

const ROUNDS = 5;

export interface PinCityRound {
  city: string;
  state: string;
  at: Spot;
  pin: Spot;
  miles: number;
  points: number;
}
/** The pins so far, and the city to find next. */
export interface PinCityBoard {
  ask: string | null;
  rounds: PinCityRound[];
}

/** A city as its list has it: name, state, latitude and longitude, and `shared` if it is. */
export function city(line: string): City {
  const [name, state, latitude, longitude, shared] = line.split('|');
  return { name: name!, state: state!, at: place(+latitude!, +longitude!), shared: !!shared };
}

const rounds = ({ pins }: Play, { cities }: Day): PinCityRound[] =>
  pins.map((pin, i) => {
    const { name, state, at } = cities[i]!;
    const off = miles(pin, at);
    return { city: name, state, at, pin, miles: off, points: score(off) };
  });

export const pinCity: Daily<Day, Play> = {
  most: 100 * ROUNDS,
  async draw(from) {
    const items = await from.least(ROUNDS);
    return {
      day: { cities: items.map(({ data }) => city(data)) },
      items: items.map((i) => i.item),
    };
  },
  start: { pins: [] },
  moves: {
    pin({ pins }, { pin }) {
      const on =
        Array.isArray(pin) &&
        pin.length === 2 &&
        MAP.every(([low, high], k) => {
          const at: unknown = pin[k];
          return Number.isInteger(at) && Number(at) >= low && Number(at) <= high;
        });
      if (!on) throw new Refused('invalid');
      return { pins: [...pins, pin as Spot] };
    },
  },
  turn: ({ pins }) => pins.length,
  points: (play, day) =>
    play.pins.length < ROUNDS
      ? null
      : rounds(play, day).reduce((sum, round) => sum + round.points, 0),
  progress: ({ pins }) => pins.length / ROUNDS,
  view(play, day): PinCityBoard {
    const next = day.cities[play.pins.length];
    return {
      ask: next ? (next.shared ? `${next.name}, ${next.state}` : next.name) : null,
      rounds: rounds(play, day),
    };
  },
};
