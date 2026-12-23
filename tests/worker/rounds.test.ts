import { createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Finished, Leaderboard, Overview } from '../../src/api.ts';
import { STEP } from '../../src/games/stack_up/rules.ts';
import worker from '../../src/worker/index.ts';
import { digest } from '../../src/worker/tokens.ts';
import { dropsOf } from '../games/stacking.ts';
import { Browser, DB, earn, fillLists, makeDsp, makePlayer, meanwhile } from './site.ts';

beforeAll(fillLists);

const at = (time: string) => vi.setSystemTime(time);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2030-01-10T20:00:00Z');
  await DB.batch(['dsps', 'boards', 'hidden'].map((table) => DB.prepare(`DELETE FROM ${table}`)));
});

type Answer = Finished & { status: number; error?: string };
const start = async (player: Browser) =>
  (await player.post('/api/rounds/stack_up/start')) as unknown as Answer;
const finish = async (player: Browser, sent: object) =>
  (await player.post('/api/rounds/stack_up/finish', sent)) as unknown as Answer;
/** A round that scores so much: a point for each crate, or two where all are `perfect`. */
const scoring = (seed: number, points: number, perfect = false) => ({
  seed,
  drops: dropsOf(
    seed,
    // From one side and the other, as a stack that leans would leave the field.
    Array.from({ length: perfect ? points / 2 : points }, (_, i) =>
      perfect ? 0 : (i % 2 ? 6 : -6) * STEP,
    ),
  ),
});
/** Lets as long go by as a round takes. */
const wait = (seconds = 600) => vi.setSystemTime(Date.now() + seconds * 1000);
/** Plays a round, from being given it to its answer. */
async function play(player: Browser, points: number, perfect = false) {
  const { seed } = await start(player);
  wait();
  return finish(player, scoring(seed, points, perfect));
}
const scores = async (player: Browser) =>
  (
    await DB.prepare(
      'SELECT period, game, points, share FROM scores WHERE player=? ORDER BY period, game',
    )
      .bind(player.id)
      .all()
  ).results;
const played = async (player: Browser) =>
  (
    await DB.prepare("SELECT played FROM records WHERE player=? AND game='stack_up'")
      .bind(player.id)
      .first<{ played: number }>()
  )?.played;
const points = async (browser: Browser, address: string) =>
  ((await browser.get(`/api/boards/${address}`)) as unknown as Leaderboard).rows.map(
    (row) => row.points,
  );
async function platformOwner() {
  const token = `link${Math.random()}`;
  await DB.prepare("INSERT INTO admins VALUES (?, 'opening', ?)")
    .bind(await digest(token), Date.now() + 60_000)
    .run();
  const browser = new Browser();
  await browser.post('/api/admin/open', { token });
  return browser;
}
const overview = async (browser: Browser) =>
  (await browser.get('/api/admin')) as unknown as Overview;

test('a round is given, scored and followed by the next', async () => {
  const player = await makePlayer((await makeDsp()).id);
  expect((await player.today()).bests).toEqual({ stack_up: 0 });
  const { seed } = await start(player);
  wait();
  const first = await finish(player, scoring(seed, 3));
  expect(first).toEqual({
    status: 200,
    points: 3,
    best: 3,
    rank: 1,
    places: null,
    seed: expect.any(Number),
  });
  expect(first.seed).not.toBe(seed);
  // Nothing is asked for between the two.
  wait();
  expect(await finish(player, scoring(first.seed, 5))).toMatchObject({ points: 5, best: 5 });
  expect(await played(player)).toBe(2);
  expect((await player.today()).bests).toEqual({ stack_up: 5 });
});

test('a period has the best of its rounds, and the overall score none of them', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const periods = async () =>
    Object.fromEntries((await scores(player)).map(({ period, points }) => [period, points]));
  await play(player, 5);
  at('2030-01-11T20:00:00Z');
  await play(player, 3);
  await play(player, 4);
  await play(player, 2);
  expect(await periods()).toEqual({ '2030-01-10': 5, '2030-01-11': 4, '2030-01': 5, all: 5 });
  at('2030-02-01T20:00:00Z');
  const { points, best, rank } = await play(player, 1);
  expect({ points, best, rank }).toEqual({ points: 1, best: 5, rank: 1 });
  at('2030-02-02T20:00:00Z');
  await play(player, 6);
  expect(await periods()).toMatchObject({ '2030-01': 5, '2030-02': 6, all: 6 });
  for (const { game, share } of await scores(player))
    expect({ game, share }).toEqual({ game: 'stack_up', share: 0 });
});

test('a round that comes to nothing counts as played, and is on no board', async () => {
  const player = await makePlayer((await makeDsp({ verified: true })).id);
  expect(await play(player, 0)).toMatchObject({ points: 0, best: 0, rank: null, places: null });
  expect(await scores(player)).toEqual([]);
  expect(await played(player)).toBe(1);
});

test('a round nobody was given, or finished already, scores nothing', async () => {
  const { id } = await makeDsp();
  const [player, mate] = [await makePlayer(id), await makePlayer(id)];
  const refused = { status: 409, error: 'not_held' };
  // Before they hold one, and then another than theirs.
  expect(await finish(player, scoring(1, 5))).toMatchObject(refused);
  const { seed } = await start(player);
  await start(mate);
  wait();
  expect(await finish(mate, scoring(seed, 5))).toMatchObject(refused);
  expect(await finish(player, scoring(seed + 1, 5))).toMatchObject(refused);
  expect(await finish(player, { drops: [0] })).toMatchObject(refused);
  // What the game refuses leaves them the round.
  expect(await finish(player, { seed, drops: [] })).toMatchObject({
    status: 422,
    error: 'invalid',
  });
  expect(await scores(player)).toEqual([]);

  await finish(player, scoring(seed, 3));
  // The same round played another way, as in another tab.
  expect(await finish(player, scoring(seed, 5))).toMatchObject(refused);
  await play(player, 1);
  expect(await finish(player, scoring(seed, 3))).toMatchObject(refused);
  expect((await player.today()).bests).toEqual({ stack_up: 3 });
  expect(await played(player)).toBe(2);
});

test('a finish sent again, or many times at once, is answered and counts once', async () => {
  const player = await makePlayer((await makeDsp({ verified: true })).id);
  const { seed } = await start(player);
  wait();
  const sent = scoring(seed, 4);
  const answers = await Promise.all(Array.from({ length: 6 }, () => finish(player, sent)));
  // A day later, by a page that never heard.
  at('2030-01-11T20:00:00Z');
  const late = await finish(player, sent);
  for (const answer of [...answers, late])
    expect(answer).toMatchObject({ status: 200, points: 4, best: 4, seed: late.seed });
  expect(answers[0]).toMatchObject({ rank: 1, places: { station: 1, all: 1 } });
  // It counted on the day it was first heard of.
  expect(late).toMatchObject({ rank: null, places: null });
  expect(await played(player)).toBe(1);
  expect((await scores(player)).map(({ period }) => period)).toEqual([
    '2030-01',
    '2030-01-10',
    'all',
  ]);
});

test('a round can’t have lasted longer than the player has had it', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const { seed } = await start(player);
  const sent = scoring(seed, 5);
  const lasted = sent.drops.at(-1)!;
  const given = Date.now();
  vi.setSystemTime(given + lasted - 2001);
  expect(await finish(player, sent)).toMatchObject({ status: 409, error: 'too_long' });
  vi.setSystemTime(given + lasted - 2000);
  expect(await finish(player, sent)).toMatchObject({ status: 200, points: 5 });
});

test('two tabs hold the same round, and one begun before midnight counts on the day it ends', async () => {
  const player = await makePlayer((await makeDsp()).id);
  // Midnight Pacific.
  at('2030-02-01T07:59:50Z');
  const rounds = await Promise.all([start(player), start(player), start(player)]);
  expect(new Set(rounds.map(({ seed }) => seed)).size).toBe(1);
  at('2030-02-01T08:00:20Z');
  expect((await start(player)).seed).toBe(rounds[0]!.seed);
  expect(await finish(player, scoring(rounds[0]!.seed, 3))).toMatchObject({ rank: 1 });
  expect((await scores(player)).map(({ period }) => period)).toEqual([
    '2030-02',
    '2030-02-01',
    'all',
  ]);
});

test('a round says where the best of the day stands, whoever it is of', async () => {
  const [here, near, far] = [
    await makeDsp({ verified: true }),
    await makeDsp({ verified: true }),
    await makeDsp({ verified: true, station: 'DKL2' }),
  ];
  const [me, mate, ...others] = [
    await makePlayer(here.id),
    await makePlayer(here.id),
    await makePlayer(near.id),
    await makePlayer(far.id),
  ] as const;
  await play(mate, 6);
  await play(others[0], 7);
  await play(others[1], 8);
  expect(await play(me, 5)).toMatchObject({ rank: 2, places: { station: 3, all: 4 } });
  wait(60);
  expect(await play(me, 9)).toMatchObject({ rank: 1, places: { station: 1, all: 1 } });
  // Not where the round itself would.
  expect(await play(me, 2)).toMatchObject({ points: 2, best: 9, rank: 1, places: { all: 1 } });
  wait(60);
  expect(await points(me, 'dsp/stack_up/today')).toEqual([9, 6]);
  expect(await points(me, 'station/stack_up/month')).toEqual([9, 7, 6]);
  expect(await points(me, 'all/stack_up/all')).toEqual([9, 8, 7, 6]);
  // Nor is it in what the daily games add up to.
  expect(await points(me, 'all/overall/all')).toEqual([]);
  expect((await me.get('/api/boards/teams/stack_up/today')).status).toBe(404);
  // Whoever isn't verified is on none.
  const fresh = await makePlayer((await makeDsp()).id);
  expect(await play(fresh, 9)).toMatchObject({ rank: 1, places: null });
});

test('a best goes along to another DSP, and leaves nothing behind', async () => {
  const [from, to] = [await makeDsp({ verified: true }), await makeDsp({ verified: true })];
  const [player, mate] = [await makePlayer(from.id), await makePlayer(from.id)];
  await play(player, 5);
  await play(mate, 3);
  await earn(player, 'wordy', 6, ['2030-01', 'all'], 100);
  await player.post('/api/move', { code: to.code, invite: to.invite });
  const { results } = await DB.prepare('SELECT DISTINCT game FROM moved ORDER BY game').all();
  expect(results).toEqual([{ game: 'overall' }, { game: 'wordy' }]);
  expect(await points(player, 'dsp/stack_up/all')).toEqual([5]);
  expect(await points(mate, 'dsp/stack_up/all')).toEqual([3]);
  expect(await play(player, 4)).toMatchObject({ best: 5, rank: 1 });
});

test('a game hidden meanwhile takes no round, and shows no best', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const owner = await platformOwner();
  const { seed } = await start(player);
  wait();
  const show = (shown: boolean) => owner.post('/api/admin/games/stack_up', { shown });
  const hidden = { status: 503, error: 'no_game' };
  // Just after it was read that it isn't.
  let acts = 1;
  player.db = meanwhile(async () => {
    if (acts-- === 1) await DB.prepare("INSERT INTO hidden VALUES ('stack_up')").run();
  });
  expect(await finish(player, scoring(seed, 3))).toMatchObject(hidden);
  player.db = DB;
  expect(await start(player)).toMatchObject(hidden);
  expect(await finish(player, scoring(seed, 3))).toMatchObject(hidden);
  expect((await player.today()).bests).toEqual({});
  expect(await scores(player)).toEqual([]);
  await show(true);
  expect(await finish(player, scoring(seed, 3))).toMatchObject({ points: 3 });
  const { games } = await overview(owner);
  expect(games.find(({ game }) => game === 'stack_up')).toEqual({
    game: 'stack_up',
    shown: true,
    played: 1,
    left: null,
  });
});

test('someone who isn’t playing holds no round', async () => {
  const player = await makePlayer((await makeDsp()).id);
  expect(await start(new Browser())).toMatchObject({ status: 401, error: 'signed_out' });
  const { seed } = await start(player);
  for (const path of ['wordy/start', 'chess/start', 'constructor/finish'])
    expect((await player.post(`/api/rounds/${path}`)).status).toBe(404);
  expect((await player.post('/api/games/stack_up/start')).status).toBe(404);
  await DB.prepare('UPDATE players SET removed_at=1 WHERE id=?').bind(player.id).run();
  expect(await finish(player, scoring(seed, 1))).toMatchObject({ status: 403, error: 'removed' });
  await DB.prepare('UPDATE players SET removed_at=NULL WHERE id=?').bind(player.id).run();
  // Gone as it is written.
  player.db = meanwhile(() => DB.prepare('DELETE FROM players WHERE id=?').bind(player.id).run());
  wait();
  expect(await finish(player, scoring(seed, 1))).toMatchObject({ status: 409, error: 'not_held' });
  expect(
    (await DB.prepare('SELECT * FROM rounds WHERE player=?').bind(player.id).all()).results,
  ).toEqual([]);
});

test('a score only a machine would make is reported once, and can be removed', async () => {
  const { id } = await makeDsp({ verified: true });
  const [fast, mate] = [await makePlayer(id), await makePlayer(id)];
  await earn(fast, 'wordy', 1, ['2030-01', 'all'], 0);
  await play(mate, 5);
  const owner = await platformOwner();
  const reports = async () => (await overview(owner)).reports;
  await play(fast, 300, true);
  expect(await reports()).toEqual([]);
  const { seed } = await start(fast);
  wait();
  const sent = scoring(seed, 302, true);
  await finish(fast, sent);
  await finish(fast, sent);
  const [report, ...rest] = await reports();
  expect(report).toMatchObject({
    kind: 'scores',
    detail: 'stack_up',
    player: fast.id,
    points: 302,
    seconds: Math.round(sent.drops.at(-1)! / 1000),
  });
  expect(rest).toEqual([]);
  // Ignored, it doesn't come back for one that is no better.
  await owner.post(`/api/admin/reports/${report!.id}`, { remove: false });
  await play(fast, 302, true);
  expect(await reports()).toEqual([]);
  await play(fast, 304, true);
  // It is about them wherever they go.
  const to = await makeDsp({ verified: true });
  await fast.post('/api/move', { code: to.code, invite: to.invite });
  await play(fast, 306, true);
  const [again, ...others] = await reports();
  expect(again).toMatchObject({ points: 304, dsp: { code: to.code } });
  expect(others).toEqual([]);

  expect(await points(fast, 'all/stack_up/all')).toEqual([306, 5]);
  await owner.post(`/api/admin/reports/${again!.id}`, { remove: true });
  expect(await reports()).toEqual([]);
  expect(await points(fast, 'all/stack_up/all')).toEqual([5]);
  expect((await fast.today()).bests).toEqual({ stack_up: 0 });
  // The others keep theirs, one that came to nothing overall too.
  expect((await scores(fast)).map(({ game, period }) => `${game} ${period}`)).toEqual([
    'overall 2030-01',
    'wordy 2030-01',
    'overall all',
    'wordy all',
  ]);
  expect(await play(fast, 2)).toMatchObject({ best: 2, rank: 1 });
});

test('each night forgets old days’ bests, and a DSP that only plays rounds isn’t idle', async () => {
  const [busy, idle] = [await makeDsp(), await makeDsp()];
  const [player, other] = [await makePlayer(busy.id), await makePlayer(idle.id)];
  // The days are drawn as they come.
  await player.today();
  await play(player, 5);
  await play(other, 5);
  at('2030-03-20T20:00:00Z');
  await play(player, 3);
  await worker.scheduled(createScheduledController({ scheduledTime: new Date() }), env);
  expect((await scores(player)).map(({ period, points }) => [period, points])).toEqual([
    ['2030-01', 5],
    ['2030-03', 3],
    ['2030-03-20', 3],
    ['all', 5],
  ]);
  const { results } = await DB.prepare('SELECT id FROM dsps').all();
  expect(results).toEqual([{ id: busy.id }]);
});
