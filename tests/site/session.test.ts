import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Board, Player, Today } from '../../src/api.ts';

const NOON = Date.parse('2030-01-10T20:00:00Z');
const MIDNIGHT = Date.parse('2030-01-11T08:00:00Z');
/** The board a day comes with. */
const TEAM = '/boards/dsp/overall/today';

const board = (turn: number, day = '2030-01-10'): Board => ({
  day,
  number: 1,
  resetsAt: day === '2030-01-10' ? MIDNIGHT : MIDNIGHT + 86_400_000,
  turn,
  progress: 0,
  result: null,
  record: { played: 0, streak: 0, bestStreak: 0, points: 0, totals: {} },
});
const player = (id: number): Player => ({
  id,
  username: `player${id}`,
  first: '',
  last: '',
  role: 'manager',
  removed: false,
  dsp: {
    id,
    code: `D${id}`,
    name: `D${id}`,
    station: 'DNX4',
    verified: true,
    invite: `invite${id}`,
  },
});
const day = (id: number, wordy = board(0)): Today => ({
  me: player(id),
  games: { wordy },
  bests: { stack_up: 0 },
  team: [],
});

/** What the page asked for and nothing has answered yet, and whom it was for. */
interface Asked {
  path: string;
  by: string | null;
  answer: (value: object, status?: number) => Promise<void>;
  fail: () => Promise<void>;
}
let waiting: Asked[];
function asked(path: string) {
  const at = waiting.findIndex((each) => each.path === path);
  if (at < 0) throw new Error(`Only ${waiting.map((each) => each.path).join() || 'nothing'} asked`);
  return waiting.splice(at, 1)[0]!;
}
/** Lets all that waits for an answer hear it. */
const heard = () => new Promise<void>((done) => setImmediate(done));

let looked: () => void;
const page = {
  cookie: '',
  hidden: false,
  addEventListener: (_: string, change: () => void) => (looked = change),
};
/** Has someone look at the page, or leave it. */
function look(at: boolean) {
  page.hidden = !at;
  looked();
}
let kept: Map<string, string>;
/** Whose day the browser has. */
const theirs = () => (JSON.parse(kept.get('today') ?? 'null') as Today | null)?.me.id;

/** The site as it opens, in a browser someone may be signed in with. */
async function open(cookie = 'signed-in=1', build = '/assets/index-a1.js') {
  page.cookie = cookie;
  vi.resetModules();
  const [session, rounds, answers, shown, entering] = await Promise.all([
    import('../../src/site/session.ts'),
    import('../../src/site/play/rounds.ts'),
    import('../../src/site/answers.ts'),
    import('../../src/site/asked.ts'),
    import('../../src/site/entering.ts'),
  ]);
  session.begin(build);
  return { ...session, ...rounds, ...answers, ...shown, ...entering };
}
/** The same, with a player's day on it. */
async function openAs(id: number) {
  const site = await open(`signed-in=${id}`);
  await asked('/today').answer(day(id));
  return site;
}
/** What a promise fails with, by its name. */
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => 'none',
    ({ message }: Error) => message,
  );

beforeEach(() => {
  vi.useFakeTimers({ now: NOON, toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  waiting = [];
  page.hidden = false;
  kept = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (name: string) => kept.get(name) ?? null,
    setItem: (name: string, value: string) => kept.set(name, value),
    removeItem: (name: string) => kept.delete(name),
  });
  vi.stubGlobal('document', page);
  vi.stubGlobal('location', { pathname: '/claim' });
  vi.stubGlobal('history', {
    replaceState: (_: null, __: string, to: string) => (location.pathname = to),
  });
  for (const name of ['scrollTo', 'addEventListener']) vi.stubGlobal(name, () => undefined);
  vi.stubGlobal(
    'fetch',
    (url: string, init: RequestInit) =>
      new Promise<Response>((resolve, reject) => {
        waiting.push({
          path: url.replace('/api', ''),
          by: new Headers(init.headers).get('x-player'),
          answer: (value, status = 200) => (resolve(Response.json(value, { status })), heard()),
          fail: () => (reject(new TypeError('Failed to fetch')), heard()),
        });
      }),
  );
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('only a browser someone may be signed in with asks who, whatever else it forgot', async () => {
  await open('');
  expect(waiting).toEqual([]);
  await openAs(1);
  expect(waiting).toEqual([]);
  expect(theirs()).toBe(1);
  expect(page.cookie).toBe('signed-in=1');
  // One whose sign-in has ended asks no more.
  await open();
  await asked('/today').answer({ error: 'signed_out' }, 401);
  expect(theirs()).toBeUndefined();
  expect(page.cookie).toContain('Max-Age=0');
});

test('a day is shown before the API has it only to the build of the site that kept it', async () => {
  /** What only a day on the page says. */
  const shown = (site: Awaited<ReturnType<typeof open>>) => site.lastAnswer(TEAM)?.answer;
  await openAs(1);
  expect(shown(await open())).toBeDefined();
  await asked('/today').answer(day(1));
  // One from before a release may lack what the site now shows.
  kept.set('today', '{}');
  const site = await open(undefined, '/assets/index-b2.js');
  expect(shown(site)).toBeUndefined();
  // Not had while the site was on its way, the day is asked for again.
  await asked('/today').fail();
  await asked('/today').answer(day(1));
  expect(shown(site)).toBeDefined();
});

test.each([
  ['a day', day(1), 200],
  ['a refusal', { error: 'signed_out' }, 401],
])(
  '%s asked for before another tab signed someone else in is not theirs',
  async (_, said, status) => {
    // Whatever the browser remembers of anyone.
    for (const forget of [() => undefined, () => kept.clear()]) {
      await openAs(1);
      forget();
      await open();
      const early = asked('/today');
      await openAs(2);
      await early.answer(said, status);
      expect(theirs()).toBe(2);
      expect(page.cookie).toBe('signed-in=2');
      await asked('/today').answer(day(2, board(1)));
      expect(kept.get('today')).toBe(JSON.stringify(day(2, board(1))));
    }
  },
);

test('nor does what else was asked for by then sign them out, or show them the day before', async () => {
  const site = await openAs(1);
  const players = failure(site.askAs('/players'));
  const refused = asked('/players');
  await openAs(2);
  await refused.answer({ error: 'signed_out' }, 401);
  expect(await players).toBe('late');
  expect(page.cookie).toBe('signed-in=2');
  site.take('wordy', { board: board(1) });
  const next = await open('signed-in=2');
  expect(next.lastAnswer(TEAM)).toBeUndefined();
  await asked('/today').answer(day(2));
  expect(next.lastAnswer(TEAM)).toBeDefined();
});

test('a page someone comes back to asks who is here where another tab signed them out', async () => {
  vi.stubGlobal('localStorage', undefined);
  (await openAs(1)).keepUp();
  look(false);
  look(true);
  expect(waiting).toEqual([]);
  look(false);
  page.cookie = 'signed-in=2';
  look(true);
  await asked('/today').answer(day(2));
  look(false);
  page.cookie = '';
  look(true);
  await asked('/today').answer({ error: 'signed_out' }, 401);
  look(true);
  expect(waiting).toEqual([]);
});

test('a day asked for before a player changed isn’t shown after', async () => {
  const site = await openAs(1);
  site.reload();
  const older = asked('/today');
  site.change({ role: 'player' });
  await older.answer(day(1));
  expect(kept.get('today')).toContain('"role":"player"');
  await asked('/today').answer({ ...day(1), me: { ...player(1), role: 'player' } });
  expect(kept.get('today')).toContain('"role":"player"');
});

test('an answer that comes once someone else is signed in is nobody’s', async () => {
  const site = await openAs(1);
  const players = failure(site.askAs('/players'));
  const boards = failure(site.askAs('/boards/all'));
  const late = [asked('/players'), asked('/boards/all')];
  expect(late[0]!.by).toBe('1');
  const out = site.signOut();
  await asked('/sign-out').answer({});
  await out;
  const entering = site.enter();
  await asked('/today').answer(day(2));
  await entering;
  await late[0]!.answer({ players: [] });
  await late[1]!.answer({ error: 'signed_out' }, 401);
  expect([await players, await boards]).toEqual(['late', 'late']);
  expect(theirs()).toBe(2);
});

test('a page of someone whom another tab signed out becomes whoever’s is signed in', async () => {
  const site = await openAs(1);
  const renaming = failure(site.askAs('/me', { username: 'mine' }));
  await asked('/me').answer({ error: 'other_player' }, 409);
  expect(await renaming).toBe('other_player');
  const day2 = asked('/today');
  expect(day2.by).toBeNull();
  await day2.answer(day(2));
  expect(theirs()).toBe(2);
  void failure(site.askAs('/players'));
  expect(asked('/players').by).toBe('2');
});

test('what let someone in isn’t asked for again when their day can’t be read', async () => {
  const site = await open('');
  const entering = failure(site.enter());
  await asked('/today').fail();
  expect(await entering).toBe('none');
  // The front page asks for their day alone.
  expect(location.pathname).toBe('/');
  const again = site.load();
  await asked('/today').answer(day(1));
  await again;
  expect(theirs()).toBe(1);
});

test('nor when too many ask at once for the day', async () => {
  const site = await open('');
  const entering = failure(site.enter());
  await asked('/today').answer({ error: 'too_many' }, 429);
  expect(await entering).toBe('none');
  expect(location.pathname).toBe('/');
});

test('the day that comes with a sign-in is shown, unless another tab signed someone else in', async () => {
  const site = await open('');
  page.cookie = 'signed-in=1';
  await site.enter(day(1));
  expect(waiting).toEqual([]);
  expect(theirs()).toBe(1);
  page.cookie = 'signed-in=2';
  const entering = site.enter(day(1));
  await asked('/today').answer(day(2));
  await entering;
  expect(theirs()).toBe(2);
});

test('what proves an address is forgotten once someone signs in, or out', async () => {
  const drafts = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    setItem: (name: string, value: string) => drafts.set(name, value),
    removeItem: (name: string) => drafts.delete(name),
  });
  const site = await open('');
  drafts.set('forgot', 'a pass');
  page.cookie = 'signed-in=1';
  await site.enter(day(1));
  expect(drafts.size).toBe(0);
  drafts.set('claim', 'a pass');
  const out = site.signOut();
  await asked('/sign-out').answer({});
  await out;
  expect(drafts.size).toBe(0);
});

test('what worked with its answer lost, and is then refused, lets someone in all the same', async () => {
  const site = await open('');
  let enterBy!: ReturnType<typeof site.useEntering>;
  renderToStaticMarkup(createElement(() => ((enterBy = site.useEntering()), null)));
  const press = () => failure(enterBy('/join', {}, { code: 'D1', username: 'ann', password: 'p' }));
  const taken = { error: 'username_taken' };
  // Refused at first, it is someone else's.
  let pressed = press();
  await asked('/join').answer(taken, 409);
  expect(await pressed).toBe('username_taken');
  pressed = press();
  await asked('/join').fail();
  expect(await pressed).toBe('Failed to fetch');
  pressed = press();
  await asked('/join').answer(taken, 409);
  await asked('/sign-in').answer({ error: 'wrong_password' }, 422);
  expect(await pressed).toBe('username_taken');
  pressed = press();
  await asked('/join').answer(taken, 409);
  await asked('/sign-in').answer({});
  await asked('/today').answer(day(1));
  expect(await pressed).toBe('none');
  expect(theirs()).toBe(1);
});

test('nobody else’s day is left in a browser that is full', async () => {
  const site = await openAs(1);
  localStorage.setItem = () => {
    throw new Error('QuotaExceededError');
  };
  const reading = site.load();
  await asked('/today').answer(day(2));
  await reading;
  expect(theirs()).toBeUndefined();
});

test('someone who may no longer do something has their role read again', async () => {
  const site = await openAs(1);
  const players = failure(site.askAs('/players'));
  await asked('/players').answer({ error: 'forbidden' }, 403);
  expect(await players).toBe('forbidden');
  const me = { ...player(1), role: 'player' };
  await asked('/today').answer({ ...day(1), me });
  expect(JSON.parse(kept.get('today')!)).toMatchObject({ me });
  expect(waiting).toEqual([]);
});

test('a move is shown unless the day went on without it, and none is lost to an older day', async () => {
  const site = await openAs(1);
  const turn = () => {
    const { wordy } = (JSON.parse(kept.get('today')!) as Today).games;
    return `${wordy!.day} ${wordy!.turn}`;
  };
  site.take('wordy', { board: board(2) });
  site.take('wordy', { board: board(1) });
  expect(turn()).toBe('2030-01-10 2');
  // A day asked for before a move may be from before it.
  const loading = site.load();
  site.take('wordy', { board: board(3) });
  await asked('/today').answer(day(1, board(2)));
  await asked('/today').answer(day(1, board(3)));
  await loading;
  expect(turn()).toBe('2030-01-10 3');
  // Yesterday's last answer comes after today's day.
  const next = site.load();
  await asked('/today').answer(day(1, board(0, '2030-01-11')));
  await next;
  site.take('wordy', { board: board(4), team: [] });
  expect(turn()).toBe('2030-01-11 0');
});

test('at midnight the day is asked for until it comes, and its boards are forgotten', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const site = await openAs(1);
  site.keepUp();
  site.tell('/boards/all/overall/today', { rows: [] });
  site.tell('/players', {});
  await vi.advanceTimersByTimeAsync(MIDNIGHT - NOON);
  await asked('/today').fail();
  // Longer apart each time.
  for (const wait of [30, 60, 120, 240, 480, 600, 600]) {
    await vi.advanceTimersByTimeAsync(wait * 1000 - 1);
    expect(waiting).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    await asked('/today').fail();
  }
  expect(site.lastAnswer('/boards/all/overall/today')).toBeDefined();
  await vi.advanceTimersByTimeAsync(600_000);
  await asked('/today').answer(day(1, board(0, '2030-01-11')));
  expect(site.lastAnswer('/boards/all/overall/today')).toBeUndefined();
  expect(site.lastAnswer('/players')).toBeDefined();
});

test('the DSP’s own board of the day is what the day last said of it', async () => {
  const site = await openAs(1);
  const shown = () => site.lastAnswer(TEAM)?.answer;
  expect(shown()).toEqual({ rows: [], mine: null });
  const team = [{ rank: 1, name: 'player1', sub: '', points: 80, me: true }];
  site.take('wordy', { board: board(1), team });
  expect(shown()).toEqual({ rows: team, mine: null });
});

test('pages ask for the next day apart, and at once where someone comes back to one', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
  const tomorrow = day(1, board(0, '2030-01-11'));
  /** A page a minute before midnight. */
  const late = async () => {
    vi.setSystemTime(MIDNIGHT - 60_000);
    kept.clear();
    (await openAs(1)).keepUp();
  };
  // One that is looked at asks within seconds.
  await late();
  await vi.advanceTimersByTimeAsync(60_000 + 9_999);
  expect(waiting).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  await asked('/today').answer(tomorrow);
  // One that isn't, within the hour.
  await late();
  look(false);
  await vi.advanceTimersByTimeAsync(60_000 + 30 * 60_000 - 1);
  expect(waiting).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);
  await asked('/today').answer(tomorrow);
  // Unless someone comes back to it before.
  page.hidden = false;
  await late();
  look(false);
  await vi.advanceTimersByTimeAsync(61_000);
  look(true);
  await asked('/today').answer(tomorrow);
  await vi.advanceTimersByTimeAsync(3_600_000);
  expect(waiting).toEqual([]);
});

test('a day read again after a while has the boards asked for again too', async () => {
  const site = await openAs(1);
  site.tell('/boards/all/huey/month', { rows: [] });
  for (const [minutes, kept] of [
    [9, true],
    [11, false],
  ] as const) {
    vi.advanceTimersByTime(minutes * 60_000);
    const reading = site.load();
    await asked('/today').answer(day(1));
    await reading;
    expect(!!site.lastAnswer('/boards/all/huey/month')).toBe(kept);
  }
});

test('a page nobody looks at asks for the day once as it turns, and then when they are back', async () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const site = await openAs(1);
  site.keepUp();
  look(false);
  // Asked for early, as by a clock ahead, it is still the old day.
  await vi.advanceTimersByTimeAsync(MIDNIGHT - NOON);
  await asked('/today').answer(day(1));
  await vi.advanceTimersByTimeAsync(8 * 3_600_000);
  expect(waiting).toEqual([]);
  look(true);
  await asked('/today').fail();
  // It goes on asking while they do.
  await vi.advanceTimersByTimeAsync(600_000);
  await asked('/today').answer(day(1, board(0, '2030-01-11')));
  expect(waiting).toEqual([]);
});

/** The page of a DSP's players, whose roles are changed as an owner would. */
function roles(site: Awaited<ReturnType<typeof open>>, path = '/players') {
  type Roles = Record<string, string>;
  return {
    shown: () => site.lastAnswer(path)?.answer,
    change: (name: string, role: string) =>
      void site.showAs<Roles>(
        path,
        (all) => ({ ...all, [name]: role }),
        () => site.askAs(`/${name}/${role}`, {}),
      ),
  };
}

test('changes are shown at once, sent in order, and undone where they fail', async () => {
  const site = await openAs(1);
  const { shown, change } = roles(site);
  site.tell('/players', { ann: 'player', bo: 'player' });
  change('ann', 'manager');
  change('bo', 'manager');
  change('ann', 'player');
  expect(shown()).toEqual({ ann: 'player', bo: 'manager' });
  // Each waits for the one before it.
  expect(waiting.map(({ path }) => path)).toEqual(['/ann/manager']);
  await asked('/ann/manager').answer({});
  await asked('/bo/manager').fail();
  expect(shown()).toEqual({ ann: 'player', bo: 'player' });
  await asked('/ann/player').fail();
  // What was done stays, though the API can't say how it is.
  await asked('/players').fail();
  expect(site.lastAnswer('/players')).toMatchObject({
    answer: { ann: 'manager', bo: 'player' },
    failed: 'unreachable',
  });
});

test('a change that was made stays, whatever was asked or changed beside it', async () => {
  const site = await openAs(1);
  const { shown, change } = roles(site);
  site.tell('/players', { ann: 'player', bo: 'player' });
  // As when the page asks how it is, and is answered in the middle of them.
  const isWaited = site.asking('/players');
  change('ann', 'manager');
  change('bo', 'manager');
  await asked('/ann/manager').answer({});
  expect(isWaited()).toBe(false);
  site.amend<Record<string, string>>('/players', (all) => ({ ...all, cy: 'player' }));
  await asked('/bo/manager').fail();
  await asked('/players').fail();
  expect(shown()).toEqual({ ann: 'manager', bo: 'player', cy: 'player' });
});

test('a change whose answer is lost has the page ask how it is', async () => {
  const site = await openAs(1);
  site.tell('/players', { ann: 'player' });
  const change = () => failure(site.changeAt('/players', site.askAs('/ann/remove', {})));
  const refused = change();
  await asked('/ann/remove').answer({ error: 'gone' }, 404);
  expect(await refused).toBe('gone');
  expect(waiting).toEqual([]);
  const lost = change();
  await asked('/ann/remove').fail();
  expect(await lost).toBe('Failed to fetch');
  await asked('/players').answer({});
  expect(site.lastAnswer('/players')?.answer).toEqual({});
});

test('changes one player left behind are neither sent nor undone for the next', async () => {
  const site = await openAs(1);
  const { shown, change } = roles(site);
  site.tell('/players', { ann: 'player' });
  change('ann', 'manager');
  change('ann', 'player');
  const first = asked('/ann/manager');
  const entering = site.enter();
  await asked('/today').answer(day(2));
  await entering;
  site.tell('/players', { cy: 'player' });
  await first.answer({ error: 'other_player' }, 409);
  expect(shown()).toEqual({ cy: 'player' });
  expect(waiting).toEqual([]);
});

test('an older answer about the day never takes the place of a newer', async () => {
  const site = await openAs(1);
  const tomorrow = day(1, board(0, '2030-01-11'));
  const [before, after] = [site.load(), site.load()];
  const older = asked('/today');
  await asked('/today').answer(tomorrow);
  await older.answer(day(1));
  await asked('/today').answer(tomorrow);
  await Promise.all([before, after]);
  expect(kept.get('today')).toContain('2030-01-11');
  // Nor of being told that they were removed.
  const reading = failure(site.load());
  const removing = failure(site.askAs('/players'));
  const removed = { error: 'removed', me: player(1) };
  await asked('/players').answer(removed, 403);
  await asked('/today').answer(day(1));
  await asked('/today').answer(removed, 403);
  expect([await reading, await removing]).toEqual(['removed', 'removed']);
  expect(theirs()).toBeUndefined();
  // Or that they were, once they are back.
  const back = [failure(site.load()), failure(site.load())];
  const old = asked('/today');
  await asked('/today').answer(day(1));
  await old.answer(removed, 403);
  await asked('/today').answer(day(1));
  expect(await Promise.all(back)).toEqual(['none', 'none']);
  expect(theirs()).toBe(1);
});

test('an answer that says no more than the last draws nothing again', async () => {
  const site = await openAs(1);
  const everyone = () => ({ players: [{ id: 1 }] });
  site.tell('/players', everyone());
  const last = site.lastAnswer('/players')!.answer;
  site.tell('/players', everyone());
  expect(site.lastAnswer('/players')!.answer).toBe(last);
});

test('signing out is for whoever is shown', async () => {
  const site = await openAs(1);
  const out = failure(site.signOut());
  const sent = asked('/sign-out');
  expect(sent.by).toBe('1');
  await sent.answer({ error: 'other_player' }, 409);
  await asked('/today').answer(day(2));
  expect(await out).toBe('other_player');
  expect(theirs()).toBe(2);
});

test('the API’s own failure is as good as no answer, as what was sent may have been done', async () => {
  const site = await openAs(1);
  const move = failure(site.askAs('/games/wordy/guess', {}));
  await asked('/games/wordy/guess').answer({ error: 'internal' }, 500);
  expect(await move).toBe('internal');
  const { Refusal } = await import('../../src/site/ask.ts');
  const again = site.askAs('/games/wordy/guess', {});
  const isRefusal = again.catch((failure: unknown) => failure instanceof Refusal);
  await asked('/games/wordy/guess').answer({ error: 'internal' }, 500);
  expect(await isRefusal).toBe(false);
});

/** A round of Stack Up that is over, and what the API says of it. */
const ROUND = { seed: 5, sent: { drops: [1200] }, points: 34 };
const FINISH = '/rounds/stack_up/finish';
const finished = (best: number) => ({ points: 34, best, rank: 1, places: null, seed: 6 });
/** The best the browser has for whoever's day it has. */
const theirBest = () => (JSON.parse(kept.get('today')!) as Today).bests.stack_up;

test('a round is kept until the API answers for it, and sent when the site is opened again', async () => {
  const site = await openAs(1);
  site.keepRound('stack_up', 1, ROUND);
  const lost = failure(site.settle('stack_up', 1));
  await asked(FINISH).fail();
  expect(await lost).toBe('Failed to fetch');
  // Asked for too much, or signed out by another tab, it is still theirs.
  for (const code of ['too_many', 'signed_out']) {
    const again = await openAs(1);
    const refused = failure(again.settle('stack_up', 1));
    await asked(FINISH).answer({ error: code }, 400);
    expect(await refused).toBe(code);
  }
  const last = await openAs(1);
  const came = last.settle('stack_up', 1);
  await asked(FINISH).answer(finished(41));
  expect(await came).toMatchObject({ seed: ROUND.seed, came: { best: 41, seed: 6 } });
  expect(theirBest()).toBe(41);
  expect(await last.settle('stack_up', 1)).toBeUndefined();
  expect(waiting).toEqual([]);
});

test('a round is not sent for another player', async () => {
  (await openAs(1)).keepRound('stack_up', 1, ROUND);
  const site = await openAs(2);
  expect(await site.settle('stack_up', 2)).toBeUndefined();
  expect(waiting).toEqual([]);
});

test('a round that cannot count is let go, and the best is again what the API has', async () => {
  const site = await openAs(1);
  site.keepRound('stack_up', 1, ROUND);
  const came = site.settle('stack_up', 1);
  await asked(FINISH).answer({ error: 'not_held' }, 409);
  expect(await came).toEqual({ seed: ROUND.seed, came: 'refused' });
  await asked('/today').answer({ ...day(1), bests: { stack_up: 20 } });
  expect(theirBest()).toBe(20);
  expect(await (await openAs(1)).settle('stack_up', 1)).toBeUndefined();
});

test('the best is what the API has once scores were taken away', async () => {
  const site = await openAs(1);
  site.keepRound('stack_up', 1, ROUND);
  site.beat('stack_up', ROUND.points);
  void site.settle('stack_up', 1);
  await asked(FINISH).answer(finished(0));
  await asked('/today').answer({ ...day(1), bests: { stack_up: 0 } });
  expect(theirBest()).toBe(0);
});

test('a round shows its score as the best only where it is one', async () => {
  const site = await open();
  await asked('/today').answer({ ...day(1), bests: { stack_up: 20 } });
  site.beat('stack_up', 34);
  expect(theirBest()).toBe(34);
  site.beat('stack_up', 12);
  expect(theirBest()).toBe(34);
});
