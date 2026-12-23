import { useState } from 'react';
import type { Playing } from '../screens.ts';

/** A day of rounds the server scores: a guess is sent, and how it did is shown until the player
 * goes on. */
export function useRounds<Shown extends { rounds: unknown[] }>({
  board,
  send,
  finish,
}: Pick<Playing<Shown>, 'board' | 'send' | 'finish'>) {
  const [state, setState] = useState<'guessing' | 'sending' | 'shown'>('guessing');
  return {
    busy: state === 'sending',
    /** The round just played, while it is shown. */
    last: (state === 'shown' ? board.rounds.at(-1) : undefined) as
      Shown['rounds'][number] | undefined,
    reveal: async (guess: object) => {
      if (state !== 'guessing') return;
      setState('sending');
      const next = await send('guess', guess).catch(() => undefined);
      setState(next ? 'shown' : 'guessing');
    },
    next: () => (board.result ? finish() : setState('guessing')),
  };
}
