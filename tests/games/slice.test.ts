import { expect, test } from 'vitest';
import {
  ROUNDS,
  score,
  shareOf,
  side,
  smaller,
  type Line,
  type Point,
} from '../../src/games/slice/cut.ts';
import { across, lengthOf, nudged, pieces } from '../../src/games/slice/pieces.ts';
import { slice, type SliceBoard } from '../../src/games/slice/server.ts';
import { SEED, shapes } from '../../src/games/slice/shapes.ts';
import worked from './slice-cuts.json' with { type: 'json' };
import { Played } from './day.ts';

type Case = { name: string; shape: string; line: Line; goal: number; points: number | null };
const { shapes: drawn, cuts } = worked as unknown as {
  shapes: Record<string, Point[]>;
  cuts: Case[];
};

// Worked out by hand.
test.each(cuts)('$name scores $points', ({ shape, line, goal, points }) => {
  const share = smaller(drawn[shape]!, line);
  expect(share === undefined ? null : score(share, goal)).toBe(points);
});

const bytes = () => crypto.getRandomValues(new Uint8Array(SEED));

test('every shape fills its square without crossing itself', () => {
  const turns = ([a, b]: Line, c: Point) =>
    Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  for (let day = 0; day < 100; day++) {
    for (const shape of shapes(bytes())) {
      const wide = [0, 1].map((k) => {
        const all = shape.map((corner) => corner[k]!);
        const [low, high] = [Math.min(...all), Math.max(...all)];
        expect(low).toBeGreaterThanOrEqual(350);
        expect(high).toBeLessThanOrEqual(3650);
        return high - low;
      });
      expect(Math.max(...wide)).toBeGreaterThanOrEqual(3299);
      const edges = shape.map((corner, i): Line => [corner, shape[(i + 1) % shape.length]!]);
      const crossed = edges.some((one, i) =>
        edges
          .slice(i + 1)
          .some(
            (other) =>
              turns(one, other[0]) * turns(one, other[1]) < 0 &&
              turns(other, one[0]) * turns(other, one[1]) < 0,
          ),
      );
      expect(crossed).toBe(false);
    }
  }
});

/** A line that takes `share` percent off the shape, straight down it. */
function aim(shape: Point[], share: number): Line {
  let [low, high] = [0, 4000];
  while (high - low > 1) {
    const x = Math.floor((low + high) / 2);
    const line: Line = [
      [x, 6000],
      [x, -2000],
    ];
    if (100 - shareOf(shape, side(shape, line)) < share) low = x;
    else high = x;
  }
  return [
    [low, 6000],
    [low, -2000],
  ];
}

test('a day shows one shape at a time and adds up its five cuts', async () => {
  const { day: given } = await slice.draw({} as never);
  const day = new Played(slice, given);
  ROUNDS.forEach(({ goal }, turn) => {
    const { shape } = day.view() as SliceBoard;
    expect(day.points()).toBeNull();
    const beside = [
      [-2000, -2000],
      [-1900, -2000],
    ];
    expect(() => day.send('cut', { line: beside })).toThrow('missed_shape');
    const line = aim(shape!, goal);
    const { rounds } = day.send('cut', { line }) as SliceBoard;
    expect(rounds).toHaveLength(turn + 1);
    expect(rounds[turn]).toMatchObject({ shape, line });
    expect(rounds[turn]!.points).toBeGreaterThan(95);
  });
  const over = day.view() as SliceBoard;
  expect(over.shape).toBeNull();
  expect(day.points()).toBe(over.rounds.reduce((sum, { points }) => sum + points, 0));
});

test.each([
  [[[0, 0]]],
  [
    [
      [0, 0],
      [1.5, 2],
    ],
  ],
  [
    [
      [0, 0],
      [7000, 2],
    ],
  ],
  [
    [
      [0, 0],
      ['1', 2],
    ],
  ],
  [undefined],
])('%j is no line', (line) => {
  const day = new Played(slice, { shapes: [drawn.square!] });
  expect(() => day.send('cut', { line })).toThrow('invalid');
});

test('a line is turned and moved by keys about its own middle', () => {
  const down: Line = [
    [2000, 0],
    [2000, 4000],
  ];
  const near = (line: Line) => line.map((point) => point.map(Math.round));
  expect(near(nudged(down, 0, -50))).toEqual([
    [2050, 0],
    [2050, 4000],
  ]);
  expect(near(nudged(down, 90, 0))).toEqual([
    [4000, 2000],
    [0, 2000],
  ]);
  // There and back is where it was.
  expect(near(nudged(nudged(down, 32, 0), -32, 0))).toEqual(down);
});

test('a line drawn anywhere, either way, makes the same two pieces once it runs right across', () => {
  const place = (): Point => [Math.random() * 4000, Math.random() * 4000];
  for (let i = 0; i < 1000; i++) {
    const shape = drawn[i % 2 ? 'u' : 'square']!;
    const loose: Line = [place(), place()];
    if (lengthOf(loose) < 300) continue;
    const line = across(loose);
    const [small, large] = pieces(shape, line);
    expect(small!.share).toBeLessThanOrEqual(large!.share);
    expect(small!.share + large!.share).toBeCloseTo(100);
    expect(pieces(shape, [line[1], line[0]])[0]!.share).toBeCloseTo(small!.share);
    // Whole numbers move a line by less than anyone can see.
    expect(Math.abs(pieces(shape, loose)[0]!.share - small!.share)).toBeLessThan(0.1);
  }
});
