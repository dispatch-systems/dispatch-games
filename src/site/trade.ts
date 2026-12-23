import type { Entered } from '../api.ts';
import { ask, isRefused } from './ask.ts';
import { askTicket } from './frame.ts';
import { letIn, welcome } from './session.ts';

/** Has the API say whom a ticket of the dashboard's is for. */
export async function trade(ticket: string | null, isAgain = false): Promise<Entered> {
  if (!ticket) throw new Error('The dashboard has no ticket.');
  try {
    return await ask<Entered>('/dispatch/enter', { ticket });
  } catch (failure) {
    // It may have taken too long to get here.
    if (!isAgain && isRefused(failure, 'ticket_ended')) return trade(await askTicket(), true);
    throw failure;
  }
}

/** Makes someone new a player, or has an account be theirs. */
export async function arrive(path: 'join' | 'connect', sent: object) {
  try {
    await welcome(await ask<Entered>(`/dispatch/${path}`, sent));
  } catch (failure) {
    // Their other browser may have, or this one with its answer lost.
    if (!isRefused(failure, 'ticket_ended')) throw failure;
    await letIn().catch(() => undefined);
  }
}
