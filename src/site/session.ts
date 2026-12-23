import { useSyncExternalStore } from 'react';
import type { Dsp, Moved, Player, Today } from '../api.ts';
import { forget } from './answers.ts';
import { ask, Refusal } from './ask.ts';
import { keep, recall } from './kept.ts';

/** Who is here. Nobody knows until the API has said, and `failed` is that it couldn't. */
export type Session =
  | { is: 'unknown'; failed?: boolean }
  | { is: 'nobody' }
  | { is: 'removed'; me: Player }
  | { is: 'player'; today: Today };

/** How long what is shown of a day is taken as it was. */
const STALE = 10 * 60_000;

let session: Session = { is: 'unknown' };
let loaded = 0;
const watching = new Set<() => void>();

/** Whose answers these are: another account's or DSP's are not to be shown. */
const whose = (of: Session) => of.is === 'player' && `${of.today.me.id} ${of.today.me.dsp.id}`;

function set(next: Session) {
  if (whose(next) !== whose(session)) forget();
  session = next;
  // Shown at once the next time the site is opened, while the API is asked.
  if (next.is === 'player') {
    keep('today', next.today);
    keep('dsp', dspOf(next.today.me));
  } else if (next.is !== 'unknown') keep('today', undefined);
  for (const changed of watching) changed();
}
const dspOf = ({ dsp: { code, name, station } }: Player): Dsp => ({ code, name, station });

export const useSession = () =>
  useSyncExternalStore(
    (changed) => {
      watching.add(changed);
      return () => watching.delete(changed);
    },
    () => session,
  );

/** The day of whoever is signed in, for what is only shown to them. */
export function useToday() {
  const now = useSession();
  if (now.is !== 'player') throw new Error('Nobody is signed in.');
  return now.today;
}

/** The DSP this browser was last signed in at. */
export const lastDsp = () => recall<Dsp>('dsp');
export const rememberDsp = (dsp: Dsp) => keep('dsp', dsp);

/** Asks the API as whoever is signed in, and notices when they no longer are. */
export async function askAs<Answer = object>(path: string, sent?: object): Promise<Answer> {
  try {
    return await ask<Answer>(path, sent);
  } catch (failure) {
    if (failure instanceof Refusal && failure.code === 'signed_out') set({ is: 'nobody' });
    if (failure instanceof Refusal && failure.code === 'removed')
      set({ is: 'removed', me: failure.more.me as Player });
    throw failure;
  }
}

/** Reads the day again, and says how it is. */
export async function load() {
  try {
    const today = await askAs<Today>('/today');
    loaded = Date.now();
    set({ is: 'player', today });
    return today;
  } catch (failure) {
    if (session.is === 'unknown') set({ is: 'unknown', failed: true });
    throw failure;
  }
}
/** The same, where nothing waits for it. */
export const reload = () => void load().catch(() => undefined);

/** Finds out who is here, as the site opens. A browser nobody signed in with asks nothing. */
export function begin() {
  const last = recall<Today>('today');
  if (!last) return set({ is: 'nobody' });
  const day = Object.values(last.games)[0];
  if (day && day.resetsAt > Date.now()) set({ is: 'player', today: last });
  reload();
}

/** Takes in what a move changed. */
export function take(game: string, { board, team }: Moved) {
  if (session.is !== 'player') return;
  const { today } = session;
  const games = { ...today.games, [game]: board };
  if (team) forget('/boards');
  set({ is: 'player', today: { ...today, games, team: team ?? today.team } });
}

/** Changes what is shown of who is signed in, before the API has it. */
export function change(me: Partial<Player>) {
  if (session.is === 'player')
    set({ is: 'player', today: { ...session.today, me: { ...session.today.me, ...me } } });
}

/** Signs out here. */
export async function signOut() {
  await ask('/sign-out', {});
  set({ is: 'nobody' });
}

/** Deletes something and the account with it, where the API says it was right to. */
export async function deleteWith(path: string, sent: object) {
  await askAs(path, sent);
  set({ is: 'nobody' });
}

/** Reads the day again when it turns, and when someone comes back to it after a while. */
export function keepUp() {
  let timer: ReturnType<typeof setTimeout>;
  const next = () => {
    clearTimeout(timer);
    if (session.is !== 'player') return;
    const [board] = Object.values(session.today.games);
    if (!board) return;
    // A browser whose clock is ahead asks until the day has turned.
    const wait = Math.max(15_000, board.resetsAt - Date.now());
    timer = setTimeout(reload, Math.min(wait, 2 ** 31 - 1));
  };
  const back = () => {
    if (!document.hidden && session.is === 'player' && Date.now() - loaded > STALE) reload();
  };
  watching.add(next);
  next();
  document.addEventListener('visibilitychange', back);
  addEventListener('online', back);
}
