import { expect, test } from 'vitest';
import { tileText } from '../../src/games/categories/board.ts';
import { categories, type CategoriesBoard } from '../../src/games/categories/server.ts';
import { Played } from './day.ts';

const groups = [
  { title: 'Fish', words: ['Bass', 'Cod', 'Pike', 'Sole'] },
  { title: 'Weapons', words: ['Bow', 'Lance', 'Mace', 'Sword'] },
  { title: 'Parts of a shoe', words: ['Heel', 'Lace', 'Tongue', 'Upper'] },
  { title: 'Spices', words: ['Clove', 'Cumin', 'Ginger', 'Sage'] },
];
/** Laid out backwards, so a tile is never where it was written. */
const order = Array.from({ length: 16 }, (_, tile) => 15 - tile);
const start = () => new Played(categories, { groups, order });
/** Guesses four tiles by their place in the puzzle as it was written. */
const guess = (day: ReturnType<typeof start>, ...tiles: number[]) =>
  day.send('guess', { tiles: tiles.map((tile) => order.indexOf(tile)) }) as CategoriesBoard;

test('a board shows sixteen tiles and only the groups found, and scores 25 off a mistake', () => {
  const day = start();
  expect(day.view()).toMatchObject({ mistakes: 0, groups: [], history: null });
  expect((day.view() as CategoriesBoard).tiles[0]).toBe('Sage');
  const missed = guess(day, 0, 1, 2, 4);
  expect(missed).toMatchObject({ oneAway: true, mistakes: 1, groups: [] });
  expect(missed.lastGuess!.map((at) => order[at])).toEqual([0, 1, 2, 4]);
  // The same four in another order.
  expect(() => guess(day, 4, 2, 0, 1)).toThrow('already_tried');
  const [found] = guess(day, 14, 15, 12, 13).groups;
  expect(found).toMatchObject({ title: 'Spices', level: 3, solved: true });
  // A tile already in a group.
  expect(() => guess(day, 12, 1, 2, 3)).toThrow('invalid_tiles');
  guess(day, 0, 1, 2, 3);
  expect(day.points()).toBeNull();
  // The third group leaves only the fourth.
  const over = guess(day, 4, 5, 6, 7);
  expect(over.groups.map(({ level }) => level)).toEqual([3, 0, 1, 2]);
  expect(over.history).toEqual([
    [0, 0, 0, 1],
    [3, 3, 3, 3],
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [2, 2, 2, 2],
  ]);
  expect(day.points()).toBe(75);
  expect(categories.tally!({}, day.play, 75)).toEqual({ solved: 1, perfect: 0, hardestFirst: 1 });
});

test.each([
  [0, 0],
  [1, 10],
  [2, 20],
])('four mistakes after %i groups end the day at %i, every group shown', (found, points) => {
  const day = start();
  for (let level = 0; level < found; level++) guess(day, ...[0, 1, 2, 3].map((i) => level * 4 + i));
  for (let miss = 0; miss < 4; miss++) {
    expect(day.points()).toBeNull();
    guess(day, 8, 9 + (miss % 2), 12, 13 + Math.floor(miss / 2));
  }
  expect(day.points()).toBe(points);
  const over = day.view() as CategoriesBoard;
  expect(over.groups).toHaveLength(4);
  expect(over.groups.filter(({ solved }) => solved)).toHaveLength(found);
  const none = { solved: 0, perfect: 0, hardestFirst: 0 };
  expect(categories.tally!({}, day.play, points)).toEqual(none);
});

test('a perfect board counts as one', () => {
  const day = start();
  for (const level of [0, 1, 2]) guess(day, ...[0, 1, 2, 3].map((i) => level * 4 + i));
  expect(day.points()).toBe(categories.most);
  expect(categories.tally!({ perfect: 2 }, day.play, 100)).toMatchObject({ perfect: 3 });
});

test.each([
  [[0, 1, 2]],
  [[0, 1, 2, 2]],
  [[0, 1, 2, 16]],
  [[0, 1, 2, -1]],
  [[0, 1, 2, 'length']],
  ['0123'],
  [undefined],
])('%j is no guess', (tiles) => {
  expect(() => start().send('guess', { tiles })).toThrow('invalid_tiles');
});

test('a long word may break between its syllables, but not beside its first or last letters', () => {
  const broken = (text: string) => tileText(text).replaceAll('\u00ad', '-');
  expect(broken('CONGRATULATIONS')).toBe('CON-GRA-TU-LA-TIONS');
  expect(broken('BACKGAMMON SET')).toBe('BACK-GAM-MON SET');
  expect(broken('ELEPHANTS')).toBe('ELE-PHANTS');
  expect(broken('CROSSING')).toBe('CROSSING');
});
