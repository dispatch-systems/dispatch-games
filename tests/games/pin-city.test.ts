import { expect, test } from 'vitest';
import { lensAt } from '../../src/games/pin_city/Lens.tsx';
import { miles, place, score, type Spot } from '../../src/games/pin_city/place.ts';
import { city, pinCity, type PinCityBoard } from '../../src/games/pin_city/server.ts';
import { drawing, Played } from './day.ts';

// d3's `geoAlbersUsa`, which drew the states, puts these cities here.
test.each([
  ['Seattle', 47.6062, -122.3321, [976, 463]],
  ['Miami', 25.7741, -80.1936, [8227, 5723]],
  ['Boise', 43.6135, -116.2035, [1701, 1577]],
  ['El Paso', 31.7587, -106.4869, [2970, 4527]],
  ['Boston', 42.3584, -71.0598, [9087, 1671]],
])('%s is where the map that drew the states puts it', (_, latitude, longitude, spot) => {
  expect(place(latitude, longitude)).toEqual(spot);
});

test.each([
  [0, 100],
  [25, 100],
  [27, 100],
  [28, 99],
  [125, 80],
  [143, 76],
  [522, 1],
  [523, 0],
  [3000, 0],
])('a pin %i miles out scores %i', (away, points) => {
  expect(score(away)).toBe(points);
});

test('miles are close to those over the ground', () => {
  // Seattle to Miami is 2,734.
  const across = miles([976, 463], [8227, 5723]);
  expect(across).toBeGreaterThan(2650);
  expect(across).toBeLessThan(2800);
});

const lines = [
  'Seattle|Washington|47.6062|-122.3321|',
  'Miami|Florida|25.7741|-80.1936|',
  'Portland|Oregon|45.5152|-122.6784|shared',
  'El Paso|Texas|31.7587|-106.4869|',
  'Boston|Massachusetts|42.3584|-71.0598|',
];

test('a day asks for one city at a time, says where it is once pinned, and adds up its pins', () => {
  const cities = lines.map(city);
  const day = new Played(pinCity, { cities });
  const asked = cities.map(({ name, state, at }, turn) => {
    const { ask } = day.view() as PinCityBoard;
    expect(day.points()).toBeNull();
    // On the city every time but the last, which is about 125 miles out.
    const pin: Spot = [at[0] - (turn === 4 ? 410 : 0), at[1]];
    const { rounds } = day.send('pin', { pin }) as PinCityBoard;
    expect(rounds).toHaveLength(turn + 1);
    expect(rounds[turn]).toMatchObject({ city: name, state, at, pin });
    return ask;
  });
  // Only a name another city has comes with its state.
  expect(asked).toEqual(['Seattle', 'Miami', 'Portland, Oregon', 'El Paso', 'Boston']);
  const over = day.view() as PinCityBoard;
  expect(over.ask).toBeNull();
  expect(over.rounds.map(({ points }) => points)).toEqual([100, 100, 100, 100, 80]);
  expect(day.points()).toBe(480);
});

test('no city comes back until every other has been asked for', async () => {
  const draw = drawing(
    pinCity,
    Array.from({ length: 23 }, (_, i) => ({ item: `City ${i}`, data: `City ${i}|Ohio|40|-83|` })),
  );
  for (let day = 1; day <= 40; day++) {
    const { day: drawn, uses } = await draw();
    expect(new Set(drawn.cities.map(({ name }) => name)).size).toBe(5);
    const times = [...uses.values()];
    expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(1);
  }
});

test.each([
  [[79, 3000]],
  [[4000, 6161]],
  [[4000.5, 3000]],
  [['4000', 3000]],
  [[4000]],
  [undefined],
])('%j is no place for a pin', (pin) => {
  const day = new Played(pinCity, { cities: lines.map(city) });
  expect(() => day.send('pin', { pin })).toThrow('invalid');
});

test.each([
  ['above the finger', [200, 400], [200, 314]],
  ['beside it at the top', [200, 90], [283, 112]],
  ['on its other side at the right', [360, 90], [277, 112]],
])('the lens is %s', (_, [x, y], [left, top]) => {
  const at = lensAt(x!, y!, { top: 50, left: 0, right: 390 });
  expect([Math.round(at.x), Math.round(at.y)]).toEqual([left, top]);
});
