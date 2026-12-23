import { expect, test } from 'vitest';
import {
  begin,
  drop,
  FIELD,
  GROUND,
  MOST,
  replay,
  sliding,
  STEP,
  type Stack,
} from '../../src/games/stack_up/rules.ts';
import { stackUp } from '../../src/games/stack_up/server.ts';
import { dropsOf, over } from './stacking.ts';

const refused = (seed: number, drops: unknown) => {
  try {
    stackUp(seed, { drops });
  } catch (failure) {
    return (failure as Error).message;
  }
  return 'scored';
};

test('a crate slides from one side of the field to the other and back, always in whole numbers', () => {
  const stack = begin(7);
  const middle = (at: number) => sliding(stack, at).x + GROUND.w / 2;
  const far = middle(0) ? 0 : FIELD;
  const crossing = FIELD / 145;
  expect(Math.abs(middle(Math.round(crossing)) - far)).toBeLessThan(STEP);
  expect(Math.abs(middle(Math.round(2 * crossing)) - middle(0))).toBeLessThan(STEP);
  for (const at of [1, 999, 123_456, 987_654_321]) {
    expect(Number.isInteger(middle(at))).toBe(true);
    expect(middle(at)).toBeGreaterThanOrEqual(0);
    expect(middle(at)).toBeLessThanOrEqual(FIELD);
  }
});

test('crates come from both sides, the same in every round of a seed', () => {
  const sides = (seed: number) =>
    Array.from({ length: 100 }, (_, height) => sliding({ ...begin(seed), height }, 0).x < 0);
  expect(sides(5)).toEqual(sides(5));
  expect(sides(5)).not.toEqual(sides(6));
  for (const seed of [0, 1, 2 ** 32 - 1]) {
    const left = sides(seed).filter(Boolean).length;
    expect(left).toBeGreaterThan(30);
    expect(left).toBeLessThan(70);
  }
});

test('what hangs over is cut off, on either side', () => {
  for (const [off, x] of [
    [30 * STEP, GROUND.x + 30 * STEP],
    [-30 * STEP, GROUND.x],
  ] as const) {
    const { stack, fell, perfect } = drop(begin(1), over(begin(1), off));
    expect(perfect).toBe(false);
    expect(Math.abs(stack.top.x - x)).toBeLessThan(STEP);
    expect(stack.top.w).toBe(GROUND.w - Math.abs(fell.x - GROUND.x));
    expect(stack).toMatchObject({ height: 1, points: 1, row: 0, over: false });
  }
});

/** A stack whose next crate is a whole step further along each millisecond. */
const slow: Stack = { ...begin(1), top: { x: 100 * STEP, w: 50 * STEP } };
/** The drop that is `off` thousandths from the top, by moving the top there. */
const dropAt = (stack: Stack, off: number) => {
  const at = 1000;
  return drop({ ...stack, top: { ...stack.top, x: sliding(stack, at).x - off } }, at);
};

test('a drop is perfect up to five steps off, and only just touching still counts', () => {
  for (const side of [-1, 1]) {
    expect(dropAt(slow, side * 5 * STEP)).toMatchObject({ perfect: true, stack: { points: 2 } });
    expect(dropAt(slow, side * (5 * STEP + 1))).toMatchObject({
      perfect: false,
      stack: { points: 1, top: { w: 45 * STEP - 1 } },
    });
    const edge = dropAt(slow, side * (50 * STEP - 1)).stack;
    expect(edge).toMatchObject({ over: false, height: 1, points: 1, top: { w: 1 } });
    // The one after it has a thousandth of a step to land on.
    expect(dropAt(edge, 0).perfect).toBe(true);
    expect(dropAt(slow, side * 50 * STEP).stack).toMatchObject({
      over: true,
      height: 0,
      points: 0,
    });
  }
});

test('from the third perfect in a row the crate grows, never past the one on the ground', () => {
  let stack: Stack = { ...begin(3), top: { x: GROUND.x, w: 160 * STEP } };
  const widths = Array.from({ length: 6 }, () => {
    ({ stack } = drop(stack, over(stack)));
    expect(stack.top.x).toBeGreaterThanOrEqual(GROUND.x);
    return stack.top.w / STEP;
  });
  expect(widths).toEqual([160, 160, 168, 176, 180, 180]);
  expect(stack.points).toBe(12);
  // One that is cut starts the count again.
  ({ stack } = drop(stack, over(stack, 40 * STEP)));
  const { w } = stack.top;
  for (const _ of [1, 2]) ({ stack } = drop(stack, over(stack)));
  expect(stack.top.w).toBe(w);
  ({ stack } = drop(stack, over(stack)));
  expect(stack.top.w).toBe(w + 8 * STEP);
});

test('the server scores a round as it was played, from its seed and its drops', () => {
  const drops = dropsOf(42, [0, 20 * STEP, 0, 0, 0, -10 * STEP]);
  const { stack, all } = replay(42, drops);
  expect(all.map(({ perfect }) => perfect)).toEqual([true, false, true, true, true, false, false]);
  expect(stackUp(42, { drops })).toEqual({ points: 10, lasted: drops.at(-1), machine: false });
  expect(stack).toMatchObject({ points: 10, height: 6, over: true });
  // The first can miss.
  expect(stackUp(42, { drops: [0] })).toEqual({ points: 0, lasted: 0, machine: false });
});

test('what couldn’t have been played is refused', () => {
  const drops = dropsOf(42, [0, 0, 0]);
  expect(refused(42, drops)).toBe('scored');
  for (const sent of [
    undefined,
    'drops',
    { length: 1 },
    [],
    // Not over, or gone on with after it was.
    drops.slice(0, -1),
    [...drops, drops.at(-1)! + 1000],
    // Back in time, between two milliseconds, and not a time.
    [drops[0], drops[0]! - 1, ...drops.slice(2)],
    [drops[0]! + 0.5, ...drops.slice(1)],
    [String(drops[0]), ...drops.slice(1)],
    [-1],
    [1e9],
    [null],
    Array(MOST + 1).fill(0),
  ])
    expect(refused(42, sent), JSON.stringify(sent)?.slice(0, 60)).toBe('invalid');
});

test('the longest round there can be fits in a request, and is a machine’s', () => {
  const seed = 2 ** 32 - 1;
  const drops = dropsOf(seed, Array(MOST).fill(0)).slice(0, -1);
  expect(stackUp(seed, { drops })).toMatchObject({ points: 2 * MOST, machine: true });
  expect(refused(seed, [...drops, drops.at(-1)! + 1])).toBe('invalid');
  // Though each number were as long as one may be.
  const longest = JSON.stringify({ seed, drops: drops.map(() => 999_999_999) });
  expect(longest.length).toBeLessThanOrEqual(4096);
});
