import type { Screens } from '../../games/screens.ts';
import { part } from '../part.ts';

type Any = Screens<object>;
const files = import.meta.glob<Any>('../../games/*/screens.tsx', { import: 'screens' });
const opened = new Map<string, Promise<Any>>();

/** Has the browser load a game's screens. */
export const loadScreens = (game: string) => files[`../../games/${game}/screens.tsx`]!();
/** The same before anyone knows the games, for the address of one. */
export const loadScreensAt = (path: string) =>
  files[`../../games/${path.slice(1).replaceAll('-', '_')}/screens.tsx`]?.().catch(() => undefined);

/** The screens of a game someone opens, for a page to draw: one promise however often it asks, as it
 * would wait for another in place of one that failed. */
export function screensOf(game: string) {
  const screens = opened.get(game) ?? part(() => loadScreens(game));
  opened.set(game, screens);
  return screens;
}
