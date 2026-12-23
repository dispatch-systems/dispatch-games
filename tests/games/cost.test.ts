import { expect, test } from 'vitest';
import type { Daily, Sent } from '../../src/games/daily.ts';
import { categories } from '../../src/games/categories/server.ts';
import { huey } from '../../src/games/huey/server.ts';
import { place } from '../../src/games/pin_city/place.ts';
import { pinCity } from '../../src/games/pin_city/server.ts';
import { DAILY } from '../../src/games/servers.ts';
import { ROUNDS } from '../../src/games/slice/cut.ts';
import { slice } from '../../src/games/slice/server.ts';
import { vault } from '../../src/games/vault/server.ts';
import { wordy } from '../../src/games/wordy/server.ts';
import { Played } from './day.ts';

/** How many moves a day takes, which has to be over with the last of them and no sooner. */
function moves<Day, Play>(game: Daily<Day, Play>, day: Day, all: [move: string, sent?: Sent][]) {
  const played = new Played(game, day);
  for (const [move, sent] of all) {
    expect(played.points()).toBeNull();
    played.send(move, sent);
  }
  expect(played.points()).not.toBeNull();
  return all.length;
}
const five = <T>(each: T) => ROUNDS.map(() => each);

test('the longest day of every daily game asks the server for 40 things at most', () => {
  const words = ['A', 'B', 'C', 'D'].map((title) => ({ title, words: ['1', '2', '3', '4'] }));
  const square = [
    [0, 0],
    [4000, 0],
    [4000, 4000],
    [0, 4000],
  ].map(([x, y]): [number, number] => [x!, y!]);
  const longest: Record<string, number> = {
    wordy: moves(wordy, { word: 'crane' }, Array(6).fill(['guess', { word: 'moist' }])),
    huey: moves(
      huey,
      { colors: five({ name: 'Red', hex: 'FF0000' }) },
      five(['guess', { hex: '00FF00' }]),
    ),
    vault: moves(vault, { code: '4096' }, [
      ...Array(3).fill(['hint']),
      ...['1234', '1235', '1236', '1237', '1238', '1239'].map((code): [string, Sent] => [
        'guess',
        { code },
      ]),
    ]),
    // Two groups found and four mistakes, as the third found ends it.
    categories: moves(
      categories,
      { groups: words, order: Array.from({ length: 16 }, (_, i) => i) },
      [
        [0, 1, 2, 3],
        [4, 5, 6, 7],
        [8, 9, 10, 12],
        [8, 9, 10, 13],
        [8, 9, 10, 14],
        [8, 9, 10, 15],
      ].map((tiles) => ['guess', { tiles }]),
    ),
    slice: moves(
      slice,
      { shapes: five(square) },
      five([
        'cut',
        {
          line: [
            [2000, -100],
            [2000, 4100],
          ],
        },
      ]),
    ),
    pin_city: moves(
      pinCity,
      { cities: five({ name: 'Tulsa', state: 'Oklahoma', at: place(36, -96), shared: false }) },
      five(['pin', { pin: [4000, 3000] }]),
    ),
  };
  expect(Object.keys(longest).sort()).toEqual(Object.keys(DAILY).sort());
  // The day itself is asked for once, and a leaderboard looked at.
  const asked = Object.values(longest).reduce((sum, count) => sum + count, 2);
  expect(asked).toBeLessThanOrEqual(40);
});
