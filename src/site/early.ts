import type { Today } from '../api.ts';
import { ask } from './ask.ts';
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
