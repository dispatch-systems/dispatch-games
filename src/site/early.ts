import type { Today } from '../api.ts';
import { ask } from './ask.ts';
import { isSignedIn } from './kept.ts';
import { loadScreensAt } from './play/screens.ts';

/** The day, asked for while the rest of the site is still on its way (`tooling/scripts.ts`). */
export const early = isSignedIn() ? ask<Today>('/today') : undefined;
// It may fail before anybody waits for it.
early?.catch(() => undefined);
// The game that is opened by its address, too.
if (early) void loadScreensAt(location.pathname);
