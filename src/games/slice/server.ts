import type { Daily } from '../daily.ts';
import { Refused } from '../refused.ts';
import { ROUNDS, score, smaller, type Line, type Point } from './cut.ts';
import { SEED, shapes } from './shapes.ts';

type Day = { shapes: Point[][] };
type Play = { lines: Line[] };

export interface SliceRound {
  shape: Point[];
  line: Line;
  points: number;
}
/** The cuts so far, and the shape to cut next. */
export interface SliceBoard {
  shape: Point[] | null;
  rounds: SliceRound[];
}

/** How far off its square a line may be given from. */
const REACH = { low: -2000, high: 6000 };
const isPlace = (sent: unknown): sent is Point =>
  Array.isArray(sent) &&
  sent.length === 2 &&
  sent.every((k) => Number.isInteger(k) && k >= REACH.low && k <= REACH.high);

const rounds = ({ lines }: Play, day: Day): SliceRound[] =>
  lines.map((line, i) => {
    const shape = day.shapes[i]!;
    return { shape, line, points: score(smaller(shape, line)!, ROUNDS[i]!.goal) };
  });

export const slice: Daily<Day, Play> = {
  most: 100 * ROUNDS.length,
  draw: () =>
    Promise.resolve({ day: { shapes: shapes(crypto.getRandomValues(new Uint8Array(SEED))) } }),
  start: { lines: [] },
  moves: {
    cut({ lines }, { line }, day) {
      if (!Array.isArray(line) || line.length !== 2 || !line.every(isPlace))
        throw new Refused('invalid');
      const cut = line as Line;
      if (smaller(day.shapes[lines.length]!, cut) === undefined) throw new Refused('missed_shape');
      return { lines: [...lines, cut] };
    },
  },
  turn: ({ lines }) => lines.length,
  points: (play, day) =>
    play.lines.length < ROUNDS.length
      ? null
      : rounds(play, day).reduce((sum, round) => sum + round.points, 0),
  progress: ({ lines }) => lines.length / ROUNDS.length,
  view: (play, day): SliceBoard => ({
    shape: day.shapes[play.lines.length] ?? null,
    rounds: rounds(play, day),
  }),
};
