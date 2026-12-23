import type { Anytime } from './anytime.ts';
import { categories } from './categories/server.ts';
import type { Daily } from './daily.ts';
import { huey } from './huey/server.ts';
import { pinCity } from './pin_city/server.ts';
import { slice } from './slice/server.ts';
import { stackUp } from './stack_up/server.ts';
import { vault } from './vault/server.ts';
import { wordy } from './wordy/server.ts';

/** What the server does for each daily game, by its folder. Nothing else names one of them. */
export const DAILY = { wordy, huey, vault, categories, slice, pin_city: pinCity } as Record<
  string,
  Daily<unknown, unknown>
>;

/** The same for each game played at any time. */
export const ANYTIME: Record<string, Anytime> = { stack_up: stackUp };

export const isGame = (game: string) => Object.hasOwn(DAILY, game) || Object.hasOwn(ANYTIME, game);
