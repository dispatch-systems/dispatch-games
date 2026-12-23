import type { Screens } from '../../games/screens.ts';

type Any = Screens<object>;
const files = import.meta.glob<Any>('../../games/*/screens.tsx', { import: 'screens' });
const loading = new Map<string, Promise<Any>>();

/** Loads a game's screens, which the browser has from then on. */
export const loadScreens = (game: string) => files[`../../games/${game}/screens.tsx`]!();

/** The same for a page to draw, which has to be given one promise however often it asks. That
 * includes one that failed: given another, it would wait for that, and so on without end. */
export function screensOf(game: string) {
  let screens = loading.get(game);
  if (!screens) {
    screens = loadScreens(game);
    loading.set(game, screens);
  }
  return screens;
}
