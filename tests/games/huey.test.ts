import { expect, test } from 'vitest';
import { score } from '../../src/games/huey/color.ts';
import { pick } from '../../src/games/huey/palette.ts';
import { huey, type HueyBoard } from '../../src/games/huey/server.ts';
import { drawing, Played } from './day.ts';

test.each([
  ['D9E2FF', 'C2CED2', 88],
  ['13131A', '1C3339', 84],
  ['FF0000', '229900', 48],
  ['733F1A', '7F5112', 91],
  ['149616', 'CAE03B', 65],
  ['FFFFFF', '000000', 0],
  ['FF00AA', 'FF00AA', 100],
  ['808080', '0000FF', 0],
])('%s guessed for %s scores %i', (guess, target, points) => {
  expect(score(guess, target)).toBe(points);
});

/** Colors spread over the whole cube, named so a few are familiar. */
const shades = Array.from({ length: 343 }, (_, i) => {
  const hex = [i % 7, Math.floor(i / 7) % 7, Math.floor(i / 49)]
    .map((step) => (step * 42).toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase();
  return { hex, name: i % 5 ? `Shade ${i}` : `Red ${i}`, uses: 0 };
});

test("a day's five colors are easy to tell apart, a familiar name first and none last", () => {
  for (let from = 0; from < shades.length; from++) {
    const day = pick(shades, [from, from * 2, from * 3, from * 5, from * 7]);
    expect(day).toHaveLength(5);
    expect(day[0]!.name).toMatch(/^Red/);
    expect(day[4]!.name).toMatch(/^Shade/);
    day.forEach(({ hex }, i) => {
      for (const other of day.slice(0, i)) expect(score(hex, other.hex)).toBeLessThanOrEqual(78);
    });
  }
});

test('no color comes back until every other has had a day', async () => {
  const draw = drawing(
    huey,
    shades.map(({ hex, name }) => ({ item: hex, data: name })),
  );
  for (let day = 1; day <= 100; day++) {
    const { uses } = await draw();
    const times = [...uses.values()];
    expect(times.reduce((sum, n) => sum + n, 0)).toBe(5 * day);
    expect(Math.max(...times) - Math.min(...times)).toBeLessThanOrEqual(1);
  }
});

const colors = ['D9E2FF', '13131A', 'FF0000', '733F1A', '149616'].map((hex, i) => ({
  name: `Shade ${i}`,
  hex,
}));

test('a palette names one color at a time, and shows a target only once it is guessed', () => {
  const day = new Played(huey, { colors });
  colors.forEach(({ name, hex }, round) => {
    const shown = day.view() as HueyBoard;
    expect(shown.name).toBe(name);
    expect(JSON.stringify(shown)).not.toContain(hex);
    expect(day.progress()).toBe(round / 5);
    expect(day.points()).toBeNull();
    // A lower-case color is the same one.
    const { rounds } = day.send('guess', { hex: hex.toLowerCase() }) as HueyBoard;
    expect(rounds[round]).toEqual({ name, guess: hex, target: hex, points: 100, reported: false });
  });
  expect((day.view() as HueyBoard).name).toBeNull();
  expect(day.points()).toBe(500);
});

test('a wrong name is reported once its round is played, and only once', () => {
  const day = new Played(huey, { colors });
  expect(() => day.send('report', { round: 0 })).toThrow('invalid');
  day.send('guess', { hex: '000000' });
  day.send('report', { round: 0 });
  day.send('report', { round: 0 });
  expect(day.play.reported).toEqual([0]);
  expect((day.view() as HueyBoard).rounds[0]!.reported).toBe(true);
  for (const round of [1, -1, 0.5, '0', undefined])
    expect(() => day.send('report', { round })).toThrow('invalid');
});

test.each(['FFF', '#FFFFFF', 'GGGGGG', 0xffffff, undefined])('%s is no color', (hex) => {
  expect(() => new Played(huey, { colors }).send('guess', { hex })).toThrow('invalid');
});
