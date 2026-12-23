import categories from './categories/cover.svg';
import huey from './huey/cover.svg';
import pinCity from './pin_city/cover.svg';
import slice from './slice/cover.svg';
import stackUp from './stack_up/cover.svg';
import vault from './vault/cover.svg';
import wordy from './wordy/cover.svg';

/** A game, as the site shows it before it is opened. */
export interface Game {
  /** Its folder here. */
  id: string;
  name: string;
  /** What its cover is drawn on. */
  color: string;
  cover: string;
}

/** Every game, in the order they are shown. */
export const GAMES: readonly Game[] = [
  { id: 'wordy', name: 'Wordy', color: '#111827', cover: wordy },
  { id: 'huey', name: 'Huey', color: '#182238', cover: huey },
  { id: 'vault', name: 'Vault', color: '#2055ed', cover: vault },
  { id: 'categories', name: 'Categories', color: '#5137ac', cover: categories },
  { id: 'slice', name: 'Slice', color: '#ff6f59', cover: slice },
  { id: 'pin_city', name: 'Pin City', color: '#0f7f5a', cover: pinCity },
  { id: 'stack_up', name: 'Stack Up', color: '#ffc63d', cover: stackUp },
];

/** The address a game is played at. */
export const addressOf = ({ id }: Game) => `/${id.replaceAll('_', '-')}`;
