import type { Today } from '../api.ts';
import { ask } from './ask.ts';
import { isSignedIn, lastShown } from './kept.ts';
import { loadScreensAt } from './play/screens.ts';

/** The day, asked for while the rest of the site is still on its way (`tooling/scripts.ts`), and who
 * was shown in this browser by then. */
export const early = isSignedIn() ? { asked: ask<Today>('/today'), by: lastShown() } : undefined;
// It may fail before anybody waits for it.
early?.asked.catch(() => undefined);
// The game that is opened by its address, too.
if (early) void loadScreensAt(location.pathname);
