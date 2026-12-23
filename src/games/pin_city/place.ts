/** A place on the map, in tenths of the units it is drawn in. */
export type Spot = [x: number, y: number];

/** The map's own edges, across and down. */
export const MAP: readonly [Spot, Spot] = [
  [80, 9680],
  [40, 6160],
];
/** The map's scale: how many of its tenths the Earth's radius takes, and that radius. */
const RADIUS = 13_000;
const RADIUS_MILES = 3958.8;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
const SOUTH = Math.sin(radians(29.5));
const NORTH = Math.sin(radians(45.5));
const CONE = (SOUTH + NORTH) / 2;

function project(latitude: number, longitude: number): Spot {
  const far = Math.sqrt(1 + SOUTH * NORTH - 2 * CONE * Math.sin(radians(latitude))) / CONE;
  const turn = CONE * radians(longitude + 96);
  return [far * Math.sin(turn), far * Math.cos(turn)];
}
/** The middle of the map, which is drawn at 4875, 3050. */
const MIDDLE = project(38.7, -96.6);

/** Where a place is on the map: Albers's equal-area projection of the lower 48, the one its
 * states are drawn in. */
export function place(latitude: number, longitude: number): Spot {
  const [x, y] = project(latitude, longitude);
  return [Math.round(4875 + RADIUS * (x - MIDDLE[0])), Math.round(3050 + RADIUS * (y - MIDDLE[1]))];
}

export const miles = (from: Spot, to: Spot) =>
  Math.round((Math.hypot(from[0] - to[0], from[1] - to[1]) * RADIUS_MILES) / RADIUS);

/** What a pin scores: 100 within 25 miles, and one less for every five after that. */
export const score = (miles: number) => Math.max(0, Math.round(100 - Math.max(0, miles - 25) / 5));
