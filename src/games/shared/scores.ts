import type { Board } from '../../api.ts';

/** What a day of five rounds came to, each scored up to 100. */
export interface Scores {
  number: number;
  streak: number;
  scores: number[];
}

export const scoresOf = (board: Board & { rounds: { points: number }[] }): Scores => ({
  number: board.number,
  streak: board.record.streak,
  scores: board.rounds.map(({ points }) => points),
});

export const sum = (scores: number[]) => scores.reduce((all, points) => all + points, 0);

/** It in words, under the game's `name`. */
export const scoresText = (name: string, { number, streak, scores }: Scores) =>
  `${name} #${number}  ·  ${sum(scores)}/500\n\n${scores.join('  ·  ')}\n🏆 Best ${Math.max(...scores)}  ·  🔥 ${streak} ${streak === 1 ? 'day' : 'days'}`;
