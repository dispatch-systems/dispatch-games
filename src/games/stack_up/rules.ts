/** Everything across is in thousandths of a step and every time in whole milliseconds, so where a
 * crate is comes out the same wherever it is worked out. */
export const STEP = 1000;
/** The field is this wide, and the middle of a crate slides from one side of it to the other. */
export const FIELD = 360 * STEP;
/** The crate on the ground, and how wide one can grow back to. */
export const GROUND = { x: 90 * STEP, w: 180 * STEP };
/** How far off its place a crate still lands perfectly. */
const NEAR = 5 * STEP;
/** How many perfect in a row have it grow, and by how much each time. */
const ROW = 3;
const GROWTH = 8 * STEP;
/** The most crates in a round, which is over with the last of them. Nobody gets there, and what is
 * sent of a round always has room for it. */
export const MOST = 400;

export interface Crate {
  /** Its left side. */
  x: number;
  w: number;
}
/** A round so far: all that decides what the next drop does. */
export interface Stack {
  seed: number;
  /** How many crates were dropped on the one on the ground. */
  height: number;
  top: Crate;
  /** When the last was dropped, and the next began to slide. */
  since: number;
  /** How many of the last were perfect. */
  row: number;
  points: number;
  over: boolean;
}

export const begin = (seed: number): Stack => ({
  seed,
  height: 0,
  top: GROUND,
  since: 0,
  row: 0,
  points: 0,
  over: false,
});

/** How far crates slide in a millisecond at a height. */
const speedAt = (height: number) => 145 + 5 * Math.min(height, 45) + 2 * Math.max(0, height - 45);

/** Whether the next crate comes from the right, by chance and the same in every round of a seed. */
function fromRight({ seed, height }: Stack) {
  let hash = Math.imul(seed ^ (height + 1), 0x9e3779b1);
  hash = Math.imul(hash ^ (hash >>> 15), 0x85ebca6b);
  return ((hash ^ (hash >>> 13)) & 1) === 1;
}

/** Where the next crate is at a moment: it slides to the far side of the field, back, and on. */
export function sliding(stack: Stack, at: number): Crate {
  const { height, since, top } = stack;
  const along = ((at - since) * speedAt(height)) % (2 * FIELD);
  const from = along > FIELD ? 2 * FIELD - along : along;
  const middle = fromRight(stack) ? FIELD - from : from;
  return { x: middle - Math.floor(top.w / 2), w: top.w };
}

export interface Dropped {
  stack: Stack;
  /** The crate as it was let go. */
  fell: Crate;
  perfect: boolean;
}

/** Lets the next crate go at a moment. What hangs over is cut off, and one that misses ends it. */
export function drop(stack: Stack, at: number): Dropped {
  const { top, height } = stack;
  const fell = sliding(stack, at);
  const off = fell.x - top.x;
  if (Math.abs(off) >= top.w)
    return { stack: { ...stack, since: at, over: true }, fell, perfect: false };
  const perfect = Math.abs(off) <= NEAR;
  const row = perfect ? stack.row + 1 : 0;
  return {
    stack: {
      ...stack,
      height: height + 1,
      top: perfect
        ? row < ROW
          ? top
          : grown(top)
        : { x: Math.max(fell.x, top.x), w: top.w - Math.abs(off) },
      since: at,
      row,
      points: stack.points + (perfect ? 2 : 1),
      over: height + 1 === MOST,
    },
    fell,
    perfect,
  };
}

/** A little wider on both sides, and still over the crate on the ground. */
function grown({ x, w }: Crate): Crate {
  const wide = Math.min(GROUND.w, w + GROWTH);
  const left = x - Math.floor((wide - w) / 2);
  return { x: Math.min(Math.max(left, GROUND.x), GROUND.x + GROUND.w - wide), w: wide };
}

/** A round played again from when each crate was dropped. */
export function replay(seed: number, drops: readonly number[]) {
  const all: Dropped[] = [];
  let stack = begin(seed);
  for (const at of drops) {
    const dropped = drop(stack, at);
    all.push(dropped);
    stack = dropped.stack;
  }
  return { stack, all };
}
