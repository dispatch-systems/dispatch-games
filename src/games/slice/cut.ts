// How a line divides a shape, and what that scores. The page does these sums to show a cut at
// once, and the server does them again to keep its score. A shape sits in a square 4000 across.

export type Point = [x: number, y: number];
/** Two places a cut runs through, and on past. */
export type Line = [Point, Point];

export const ROUNDS = [
  { goal: 50, name: 'Half', ask: 'Cut it in half' },
  { goal: 50, name: 'Half', ask: 'Cut it in half' },
  { goal: 100 / 3, name: 'Third', ask: 'Cut off a third' },
  { goal: 25, name: 'Quarter', ask: 'Cut off a quarter' },
  { goal: 20, name: 'Fifth', ask: 'Cut off a fifth' },
] as const;

/** The least a cut takes off, in percent: any less and the line only grazed the shape. */
const LEAST = 0.5;

/** Twice the area the corners enclose, less than zero when they run the other way around. */
const area = (corners: Point[]) =>
  corners.reduce((sum, p, i) => {
    const q = corners[(i + 1) % corners.length]!;
    return sum + p[0] * q[1] - p[1] * q[0];
  }, 0);

/** The corners of what lies on one side of the line. Turned around, it gives the other's. */
export function side(shape: Point[], [a, b]: Line) {
  const from = (p: Point) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
  return shape.flatMap((p, i) => {
    const q = shape[(i + 1) % shape.length]!;
    const [at, next] = [from(p), from(q)];
    const kept: Point[] = at >= 0 ? [p] : [];
    if (at * next < 0) {
      const t = at / (at - next);
      kept.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
    }
    return kept;
  });
}

/** How much of the shape those corners are, in percent. */
export const shareOf = (shape: Point[], corners: Point[]) => (100 * area(corners)) / area(shape);

/** How much of the shape a line's smaller piece is, in percent. Nothing when it misses. */
export function smaller(shape: Point[], line: Line) {
  const share = shareOf(shape, side(shape, line));
  const least = Math.min(share, 100 - share);
  return least >= LEAST ? least : undefined;
}

/** What that piece scores: 8 points off for each percent it is from the goal. */
export const score = (share: number, goal: number) =>
  Math.max(0, Math.round(100 - 8 * Math.abs(share - goal)));
