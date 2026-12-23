import { useSyncExternalStore } from 'react';
import type { Board, Dsp, Leaderboard, Moved, Player, Today } from '../api.ts';
import { forget, forgetOwn, same, tell } from './answers.ts';
import { ask, Refusal } from './ask.ts';
import { forgetDrafts } from './draft.ts';
import { askToday, early } from './early.ts';
import { forgetSignIn, keep, recall, signedInAs } from './kept.ts';
import { go } from './route.tsx';

/** Who is here. Nobody knows until the API has said, and `failed` is that it couldn't. */
export type Session =
  | { is: 'unknown'; failed?: boolean }
  | { is: 'nobody' }
  | { is: 'removed'; me: Player }
  | { is: 'player'; today: Today };

/** How long what is shown of a day is taken as it was. */
const STALE = 10 * 60_000;
/** How long after a day ends it is asked for the next, at first. */
const SOON = 15_000;
/** Over how long after a day ends pages ask for the next, as every one open would at once: those
 * being looked at, and the others. */
const SPREAD = { seen: 20_000, hidden: 60 * 60_000 };

let session: Session = { is: 'unknown' };
let loaded = 0;
/** How many times the day was asked for, and the last of those that something newer is known since. */
let reads = 0;
let outdated = 0;
/** The build of the site this is, by the address of its first script. */
let build: string;
const watching = new Set<() => void>();

/** Whose what is shown is: another account's or DSP's isn't theirs to see. */
export const whose = (me?: Player) => me && `${me.id} ${me.dsp.id}`;
const shown = () =>
  session.is === 'player' ? session.today.me : session.is === 'removed' ? session.me : undefined;
const boardOf = (today?: Today): Board | undefined => today && Object.values(today.games)[0];

function set(next: Session) {
  const [last, me] = [session, shown()];
  session = same(last, next);
  if (whose(shown()) !== whose(me)) {
    forgetOwn();
    if (last.is !== 'unknown') forgetDrafts();
  }
  if (next.is === 'player') {
    if (last.is === 'player' && boardOf(last.today)?.day !== boardOf(next.today)?.day)
      forget('/boards');
    const { team } = next.today;
    if (last.is !== 'player' || last.today.team !== team)
      tell('/boards/dsp/overall/today', { rows: team, mine: null } satisfies Leaderboard);
    // Shown at once the next time the site is opened, while the API is asked.
    keep('today', next.today);
    keep('build', build);
    keep('dsp', dspOf(next.today.me));
  } else if (next.is !== 'unknown') keep('today', undefined);
  if (next.is === 'nobody') forgetSignIn();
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

/** Gives what the API answers whoever is shown, and notices where it says they are no longer
 * here. It is too late for either once someone else is shown, or it isn't `news`. */
async function noticing<Answer>(asking: Promise<Answer>, isNews = () => true) {
  const by = whose(shown());
  const isLate = () => whose(shown()) !== by || !isNews();
  try {
    const answer = await asking;
    if (!isLate()) return answer;
  } catch (failure) {
    if (!isLate()) {
      if (failure instanceof Refusal) notice(failure);
      throw failure;
    }
  }
  throw new Refusal('late');
}
function notice({ code, more }: Refusal) {
  if (code === 'signed_out') set({ is: 'nobody' });
  if (code === 'removed') {
    outdated = reads;
    set({ is: 'removed', me: more.me as Player });
  }
  // They have another role now.
  if (code === 'forbidden') reload();
  // Another tab signed someone else in.
  if (code === 'other_player') enter().catch(() => undefined);
}

/** Asks the API as whoever is signed in. */
export function askAs<Answer = object>(path: string, sent?: object) {
  const by = signedInAs();
  // Another tab may sign someone else in before the answer is here.
  const isNews = () => [by, undefined].includes(signedInAs());
  return noticing(ask<Answer>(path, sent, shown()?.id), isNews);
}

/** Reads the day again, and says how it is. */
export async function load({ asked, by } = askToday()): Promise<Today> {
  const read = ++reads;
  const isNews = () => read > outdated && signedInAs() === by;
  try {
    const today = await noticing(asked, isNews);
    outdated = read;
    // A board that is open is as old as the day was.
    if (loaded && Date.now() - loaded > STALE) forget('/boards');
    loaded = Date.now();
    set({ is: 'player', today });
    return today;
  } catch (failure) {
    if (failure instanceof Refusal && failure.code === 'late' && !isNews()) return load();
    if (session.is === 'unknown') set({ is: 'unknown', failed: true });
    throw failure;
  }
}
/** The same, where nothing waits for it. */
export const reload = () => void load().catch(() => undefined);

/** Shows the day of whoever has just come to be signed in, which what let them in answers with, or
 * reads it. Where that can't be, it is all there is left to ask for: what let them in may work only
 * once. */
export async function enter(day: Partial<Today> = {}) {
  // Another tab may have signed someone else in since.
  if (day.me && day.me.id === signedInAs()) {
    outdated = reads;
    loaded = Date.now();
    return set({ is: 'player', today: day as Today });
  }
  try {
    await load();
  } catch (failure) {
    if (failure instanceof Refusal && failure.code !== 'too_many') throw failure;
    set({ is: 'unknown', failed: true });
    go('/', { instead: true });
  }
}

/** Finds out who is here, as the site opens. A browser nobody is signed in with asks nothing. */
export function begin(script: string) {
  build = script;
  // Another build may have kept a day that this one can't show.
  if (recall('build') !== build) keep('today', undefined);
  const by = signedInAs();
  if (!by) return set({ is: 'nobody' });
  const today = recall<Today>('today');
  if (today?.me.id === by && (boardOf(today)?.resetsAt ?? 0) > Date.now())
    set({ is: 'player', today });
  // A slow line may have had no room for it beside the site.
  const again = (failure: unknown) => {
    if (failure instanceof Refusal) throw failure;
    return ask<Today>('/today');
  };
  load(early && { ...early, asked: early.asked.catch(again) }).catch(() => undefined);
}

/** Takes in what a move changed, unless the day or its board has gone on since. */
export function take(game: string, { board, team }: Moved) {
  if (session.is !== 'player') return;
  const { today } = session;
  const known = today.games[game];
  if (known?.day !== board.day || known.turn > board.turn) return;
  outdated = reads;
  if (team) forget('/boards');
  const games = { ...today.games, [game]: board };
  set({ is: 'player', today: { ...today, games, team: team ?? today.team } });
}

/** Shows what a round scored as the player's best, where it is. */
export function beat(game: string, points: number) {
  if (session.is !== 'player') return;
  const { today } = session;
  if (points <= (today.bests[game] ?? points)) return;
  outdated = reads;
  set({ is: 'player', today: { ...today, bests: { ...today.bests, [game]: points } } });
}

/** Changes what is shown of who is signed in, once the API has. */
export function change(me: Partial<Player>) {
  outdated = reads;
  if (session.is === 'player')
    set({ is: 'player', today: { ...session.today, me: { ...session.today.me, ...me } } });
}

/** Signs out here, to where the next one signs in. */
export async function signOut() {
  await askAs('/sign-out', {});
  set({ is: 'nobody' });
  go('/sign-in', { instead: true });
}

/** Deletes something and the account with it, where the API says it was right to. */
export async function deleteWith(path: string, sent: object) {
  await askAs(path, sent);
  set({ is: 'nobody' });
  keep('dsp', undefined);
  go('/', { instead: true });
}

/** Reads the day again when it turns, and when someone comes back to it after a while. */
export function keepUp() {
  const place = Math.random();
  let timer: ReturnType<typeof setTimeout>;
  let wait = SOON;
  const next = () => {
    clearTimeout(timer);
    const board = session.is === 'player' && boardOf(session.today);
    if (!board) return;
    const spread = place * (document.hidden ? SPREAD.hidden : SPREAD.seen);
    const left = board.resetsAt + spread - Date.now();
    if (left > 0) wait = SOON;
    timer = setTimeout(turn, Math.min(Math.max(left, wait), 2 ** 31 - 1));
  };
  const read = () => void load().catch(next);
  // The API can be out of reach, and a clock ahead of the day. It is asked less and less often,
  // and by a page nobody looks at only once until they do.
  const turn = () => {
    if (document.hidden && wait > SOON) return;
    wait = Math.min(2 * wait, STALE);
    read();
  };
  const back = () => {
    next();
    if (document.hidden) return;
    // Another tab may have signed in, or out.
    const other = signedInAs() !== shown()?.id;
    const day = session.is === 'player' && boardOf(session.today);
    const over = day && day.resetsAt <= Date.now();
    const old = session.is === 'player' && Date.now() - loaded > STALE;
    if (other || over || old || session.is === 'unknown') read();
  };
  watching.add(next);
  next();
  document.addEventListener('visibilitychange', back);
  addEventListener('online', back);
}
