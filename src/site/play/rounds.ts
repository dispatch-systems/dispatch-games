import type { Finished, Round } from '../../api.ts';
import type { Played } from '../../games/screens.ts';
import { forget } from '../answers.ts';
import { isRefused, Refusal } from '../ask.ts';
import { keep, recall } from '../kept.ts';
import { askAs, beat, reload } from '../session.ts';

/** The refusals that are of whoever asks, or of asking now. The round is still to be answered. */
const OTHERWISE = ['signed_out', 'other_player', 'removed', 'too_many', 'late'];

/** The rounds that are over and that the API has yet to answer for. The browser remembers them too,
 * where it can. */
const unsent = new Map<string, Played<object>>();
const nameOf = (game: string, by: number) => `round ${game} ${by}`;

/** Keeps a round of a player's until the API has answered for it. */
export function keepRound(game: string, by: number, round: Played<object>) {
  unsent.set(nameOf(game, by), round);
  keep(nameOf(game, by), round);
}

/** A round the API has answered for, by its seed, and what it came to: `refused` where it can't
 * count, whenever it is sent. */
export interface Settled {
  seed: number;
  came: Finished | 'refused';
}

/** Sends a round that is kept, if there is one. Another tab may have played it. */
export async function settle(game: string, by: number): Promise<Settled | undefined> {
  const name = nameOf(game, by);
  const round = unsent.get(name) ?? recall<Played<object>>(name);
  if (!round) return undefined;
  const { seed, sent, points } = round;
  let came: Settled['came'];
  try {
    came = await askAs<Finished>(`/rounds/${game}/finish`, { ...sent, seed });
  } catch (failure) {
    if (!(failure instanceof Refusal) || OTHERWISE.includes(failure.code)) throw failure;
    came = 'refused';
  }
  unsent.delete(name);
  // Another tab may have finished one since.
  if (recall<Round>(name)?.seed === seed) keep(name, undefined);
  // Its score was shown as if it counted. One taken away since is in no best.
  if (came === 'refused' || came.best < points) reload();
  else {
    beat(game, came.best);
    for (const who of ['dsp', 'station', 'all']) forget(`/boards/${who}/${game}/`);
  }
  return { seed, came };
}

/** Asks for the round that the player holds. */
export async function start(game: string) {
  try {
    return await askAs<Round>(`/rounds/${game}/start`, {});
  } catch (failure) {
    // The day then says so too.
    if (isRefused(failure, 'no_game')) reload();
    throw failure;
  }
}
