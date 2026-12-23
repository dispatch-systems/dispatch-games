import type { Screens } from '../../games/screens.ts';
import { part } from '../part.ts';

const files = import.meta.glob('../../games/*/screens.tsx', { import: 'screens' });
const opened = new Map<string, Promise<unknown>>();

export const loadPlaying = () => import('./Playing.tsx');
const loadScreens = (game: string) => files[`../../games/${game}/screens.tsx`]!();
/** Has the browser load a game: its screens, and the page they are on. */
export const loadGame = (game: string) => Promise.all([loadScreens(game), loadPlaying()]);
/** The same before anyone knows the games, for the address of one. */
export function loadGameAt(path: string) {
  const game = path.slice(1).replaceAll('-', '_');
  if (`../../games/${game}/screens.tsx` in files) loadGame(game).catch(() => undefined);
}

/** The screens of a game someone opens, for a page to draw: one promise however often it asks, as it
 * would wait for another in place of one that failed. */
export function screensOf<Kind = Screens<object>>(game: string) {
  const screens = opened.get(game) ?? part(() => loadScreens(game));
  opened.set(game, screens);
  return screens as Promise<Kind>;
}
