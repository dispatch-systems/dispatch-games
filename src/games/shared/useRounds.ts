import { useRef, useState } from 'react';
import type { Playing } from '../screens.ts';

/** A day of rounds the server scores: a guess is sent, and how it did is shown until the player
 * goes on. */
export function useRounds<Shown extends { rounds: unknown[] }>({
  board,
  send,
  finish,
}: Pick<Playing<Shown>, 'board' | 'send' | 'finish'>) {
  const { rounds } = board;
  /** How many rounds the player has gone on from. */
  const [seen, setSeen] = useState(rounds.length);
  /** The round being answered. It is once the board has it, in the same moment, so that no press
   * falls between the two. */
  const [sent, setSent] = useState<number>();
  const busy = sent === rounds.length;
  /** Whether they went on before the answer came. */
  const hurried = useRef(false);
  const goOn = (from: typeof board) => (from.result ? finish() : setSeen(from.rounds.length));
  /** The round just played, while it is shown. */
  const last = (rounds.length > seen ? rounds.at(-1) : undefined) as
    Shown['rounds'][number] | undefined;
  return {
    /** The place among the day's of the round on the page. */
    at: rounds.length - (last ? 1 : 0),
    last,
    busy,
    guess: async (move: string, said: object) => {
      if (busy || last) return;
      hurried.current = false;
      setSent(rounds.length);
      const after = await send(move, said).catch(() => undefined);
      setSent(undefined);
      if (after && hurried.current) goOn(after);
    },
    next: () => {
      if (busy) hurried.current = true;
      else goOn(board);
    },
  };
}
