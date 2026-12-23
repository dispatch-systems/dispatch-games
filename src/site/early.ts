import type { Today } from '../api.ts';
import { ask } from './ask.ts';
import { askWho, isFramed } from './frame.ts';
import { signedInAs } from './kept.ts';
import { loadScreensAt } from './play/screens.ts';

/** Asks for the day, `by` whoever is signed in. Another tab may sign someone else in before the
 * answer is here. */
export const askToday = () => ({ asked: ask<Today>('/today'), by: signedInAs() });

/** The day, asked for while the rest of the site is still on its way (`tooling/scripts.ts`). */
export const early = signedInAs() ? askToday() : undefined;
// It may fail before anybody waits for it.
early?.asked.catch(() => undefined);
// The game that is opened by its address, too.
if (early) void loadScreensAt(location.pathname);

/** Who is at the dashboard that holds the site, asked as early. */
export const earlyWho = isFramed ? askWho() : undefined;
earlyWho?.catch(() => undefined);

/** What the API is asked of an invite, and of a link to a new password. */
export const inviteAt = (code: string, invite: string) => `/dsps/${code}/${invite}`;
export const resetAt = (token: string) => `/resets/${token}`;

/** What a link opened the site for, asked for as early. */
let linked = opened(location.pathname.split('/').filter(Boolean));
function opened([first, second]: string[]) {
  if (!first || !second || first === 'claim' || first === 'forgot') return undefined;
  const path = first === 'r' ? resetAt(second) : inviteAt(first, second);
  const asked = ask(path);
  asked.catch(() => undefined);
  return { path, asked };
}
/** Asks for what is at `path`, unless it was as the site opened and nobody has had the answer. */
export function askLinked(path: string) {
  const early = linked;
  linked = undefined;
  return early?.path === path ? early.asked : ask(path);
}
