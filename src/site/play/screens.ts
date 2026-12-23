import type { Screens } from '../../games/screens.ts';

type Any = Screens<object>;
const files = import.meta.glob<Any>('../../games/*/screens.tsx', { import: 'screens' });
const loading = new Map<string, Promise<Any>>();

/** A game's screens, loaded once. */
export function screensOf(game: string) {
  let screens = loading.get(game);
  if (!screens) {
    screens = files[`../../games/${game}/screens.tsx`]!();
    loading.set(game, screens);
    // Asked for again where it couldn't be.
    screens.catch(() => loading.delete(game));
  }
  return screens;
}
