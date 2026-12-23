import type { Daily } from '../daily.ts';
import { Refused } from '../refused.ts';
import { score } from './color.ts';
import { pick, ROUNDS } from './palette.ts';

type Day = { colors: { name: string; hex: string }[] };
/** `reported`: the rounds whose name the player says is wrong. */
type Play = { guesses: string[]; reported: number[] };

export interface HueyRound {
  name: string;
  guess: string;
  target: string;
  points: number;
  reported: boolean;
}
/** The palette so far. Of the next color only its name is known. */
export interface HueyBoard {
  name: string | null;
  rounds: HueyRound[];
}

const rounds = ({ guesses, reported }: Play, { colors }: Day): HueyRound[] =>
  guesses.map((guess, i) => {
    const { name, hex: target } = colors[i]!;
    return { name, guess, target, points: score(guess, target), reported: reported.includes(i) };
  });

export const huey: Daily<Day, Play> = {
  most: 100 * ROUNDS,
  async draw(from) {
    const shades = await from.every();
    const chosen = pick(
      shades.map(({ item, data, uses }) => ({ hex: item, name: data, uses })),
      crypto.getRandomValues(new Uint32Array(ROUNDS)),
    );
    return {
      day: { colors: chosen.map(({ name, hex }) => ({ name, hex })) },
      items: chosen.map(({ hex }) => hex),
    };
  },
  start: { guesses: [], reported: [] },
  moves: {
    guess(play, { hex }) {
      if (typeof hex !== 'string' || !/^[0-9a-f]{6}$/i.test(hex)) throw new Refused('invalid');
      return { ...play, guesses: [...play.guesses, hex.toUpperCase()] };
    },
    report(play, { round }) {
      if (typeof round !== 'number' || !play.guesses[round]) throw new Refused('invalid');
      if (play.reported.includes(round)) return play;
      return { ...play, reported: [...play.reported, round] };
    },
  },
  late: ['report'],
  turn: ({ guesses }) => guesses.length,
  points: (play, day) =>
    play.guesses.length < ROUNDS
      ? null
      : rounds(play, day).reduce((sum, round) => sum + round.points, 0),
  progress: ({ guesses }) => guesses.length / ROUNDS,
  view: (play, day): HueyBoard => ({
    name: day.colors[play.guesses.length]?.name ?? null,
    rounds: rounds(play, day),
  }),
};
