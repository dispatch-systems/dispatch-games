import { ROUNDS, type Point } from './cut.ts';

/** Around the middle: how far around, and how far out. */
type Corner = readonly [angle: number, far: number];
/** Something from 0 up to 1, by chance. */
type Roll = () => number;

const TAU = 2 * Math.PI;
/** How many straight steps draw the curve from one corner to the next. */
const STEPS = 12;
/** Bytes of chance to draw a day from: more than its longest shapes take. */
export const SEED = 256;

/** What a shape is like before chance has its say: how many corners, from the least up to the
 * most, and how far out each is. */
const FORMS: readonly {
  corners: (between: Between) => number;
  far: (corner: number) => readonly [number, number];
}[] = [
  // A few corners, none far in.
  { corners: (between) => Math.floor(between(5, 8)), far: () => [0.65, 1] },
  // Many corners, near the middle and far from it.
  { corners: (between) => Math.floor(between(8, 12)), far: () => [0.4, 1] },
  // Arms of uneven lengths.
  {
    corners: (between) => 2 * Math.floor(between(4, 8)),
    far: (corner) => (corner % 2 ? [0.35, 0.55] : [0.65, 1]),
  },
  // Round but for one deep bite.
  {
    corners: (between) => Math.floor(between(8, 11)),
    far: (corner) => (corner < 2 ? [0.2, 0.4] : [0.8, 1]),
  },
];
type Between = (low: number, high: number) => number;

/** A day's shapes: five of the eight kinds in any order, so no two are alike, each with its own
 * corners, stretch and tilt. Every form comes with straight edges and with curves. */
export function shapes(seed: Uint8Array): Point[][] {
  let at = 0;
  const roll = () => seed[at++]! / 256;
  const kinds = FORMS.flatMap((form) => [
    { form, curved: false },
    { form, curved: true },
  ]);
  return ROUNDS.map(() => {
    const pick = Math.floor(kinds.length * roll());
    const { form, curved } = kinds[pick]!;
    kinds[pick] = kinds.at(-1)!;
    kinds.pop();
    const [narrow, tilt] = [0.55 + 0.45 * roll(), TAU * roll()];
    const corners = around(form, roll);
    const edge = curved ? smooth(corners) : corners;
    // Narrowed one way and then turned, so a long shape lies at any slant.
    return fitted(
      edge.map(([angle, far]) => {
        const [x, y] = [far * Math.cos(angle), narrow * far * Math.sin(angle)];
        return [x * Math.cos(tilt) - y * Math.sin(tilt), x * Math.sin(tilt) + y * Math.cos(tilt)];
      }),
    );
  });
}

/** Corners around a middle. The edge goes around once, so it never crosses itself. */
function around(form: (typeof FORMS)[number], roll: Roll): Corner[] {
  const between: Between = (low, high) => low + (high - low) * roll();
  const count = form.corners(between);
  return Array.from({ length: count }, (_, i) => {
    const far = between(...form.far(i));
    return [(TAU * (i + between(-0.3, 0.3))) / count, far];
  });
}

/** The corners joined by curves, the distance easing from each one's to the next's. */
const smooth = (corners: Corner[]): Corner[] =>
  corners.flatMap(([angle, far], i) => {
    const [next, then] = corners[(i + 1) % corners.length]!;
    const turn = (((next - angle) % TAU) + TAU) % TAU;
    return Array.from({ length: STEPS }, (_, step): Corner => {
      const along = step / STEPS;
      const eased = (1 - Math.cos(Math.PI * along)) / 2;
      return [angle + turn * along, far + (then - far) * eased];
    });
  });

/** Sizes a shape to its square, with room around it to begin a cut in. */
function fitted(corners: Point[]): Point[] {
  const [x, y] = ([0, 1] as const).map((k) => {
    const all = corners.map((corner) => corner[k]);
    return { low: Math.min(...all), high: Math.max(...all) };
  }) as [Range, Range];
  const scale = 3300 / Math.max(x.high - x.low, y.high - y.low);
  const place = (at: number, { low, high }: Range) =>
    Math.round(2000 + scale * (at - (low + high) / 2));
  return corners.map((corner) => [place(corner[0], x), place(corner[1], y)]);
}
type Range = { low: number; high: number };
