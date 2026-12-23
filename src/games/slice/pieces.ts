import { shareOf, side, smaller, type Line, type Point } from './cut.ts';
import type { SliceRound } from './server.ts';

/** A side of the cut, and how much of the shape it is, in percent. */
export interface Piece {
  corners: Point[];
  share: number;
}

export const lengthOf = ([a, b]: Line) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const percent = (share: number) => `${share.toFixed(1)}%`;

/** How much of its shape a round's smaller piece is, in percent. */
export const cutOff = ({ shape, line }: SliceRound) => smaller(shape, line) ?? 0;

/** The two pieces a line makes of a shape, the smaller first. */
export function pieces(shape: Point[], [a, b]: Line): Piece[] {
  const piece = (line: Line): Piece => {
    const corners = side(shape, line);
    return { corners, share: shareOf(shape, corners) };
  };
  return [piece([a, b]), piece([b, a])].sort((one, other) => one.share - other.share);
}

/** A line turned about its middle, in degrees, and moved to its side. */
export function nudged([a, b]: Line, turn: number, aside: number): Line {
  const half = lengthOf([a, b]) / 2;
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) + (turn * Math.PI) / 180;
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
  const [x, y] = [(a[0] + b[0]) / 2 - dy * aside, (a[1] + b[1]) / 2 + dx * aside];
  return [
    [x - dx * half, y - dy * half],
    [x + dx * half, y + dy * half],
  ];
}

/** The same line in whole numbers, from one side of the square to the other. */
export function across([a, b]: Line): Line {
  const length = lengthOf([a, b]);
  const [x, y] = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  const middle = (2000 - a[0]) * x + (2000 - a[1]) * y;
  const at = (along: number): Point => [Math.round(a[0] + x * along), Math.round(a[1] + y * along)];
  return [at(middle - 2150), at(middle + 2150)];
}

/** Where a piece has the most room for its label, which is three times as wide as it is tall. */
export function roomiest(corners: Point[]): Point {
  const flat = corners.map(([x, y]): Point => [x / 3, y]);
  const edges = flat.map((p, i) => [p, flat[(i + 1) % flat.length]!] as const);
  let best = flat[0]!;
  let most = 0;
  for (let x = 100; x < 1270; x += 30)
    for (let y = 300; y < 3800; y += 90) {
      let inside = false;
      let room = Infinity;
      for (const [p, q] of edges) {
        const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
        if (p[1] > y !== q[1] > y && x < (dx * (y - p[1])) / dy + p[0]) inside = !inside;
        const along = ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1);
        const t = Math.max(0, Math.min(1, along));
        room = Math.min(room, Math.hypot(x - p[0] - t * dx, y - p[1] - t * dy));
      }
      if (inside && room > most) [best, most] = [[x, y], room];
    }
  return [best[0] * 3, best[1]];
}
