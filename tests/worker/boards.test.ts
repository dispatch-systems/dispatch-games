import { beforeEach, expect, test, vi } from 'vitest';
import type { Leaderboard, Player } from '../../src/api.ts';
import { boardReads, leaderboard } from '../../src/worker/boards.ts';
import { byId } from '../../src/worker/session.ts';
import { Browser, DB, drawn, earn, fillLists, makeDsp, makePlayer, meanwhile } from './site.ts';

const DAY = '2030-01-10';
const PERIODS = [DAY, '2030-01', 'all'];
const at = (time: string) => vi.setSystemTime(time);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2030-01-10T20:00:00Z');
  await DB.batch(['dsps', 'boards'].map((table) => DB.prepare(`DELETE FROM ${table}`)));
});
const board = async (browser: Browser, address: string) =>
  (await browser.get(`/api/boards/${address}`)) as unknown as Leaderboard & { status: number };
/** A DSP and players who scored in Wordy today, the first of them its owner. */
async function dspOf(scores: number[], made: Parameters<typeof makeDsp>[0] = { verified: true }) {
  const dsp = await makeDsp(made);
  const players: Browser[] = [];
  for (const points of scores) {
    const player = await makePlayer(dsp.id, { role: players.length ? 'player' : 'owner' });
    if (points) await earn(player, 'wordy', points, PERIODS);
    players.push(player);
  }
  return { ...dsp, players };
}
/** Asks for Wordy's board, where only what comes after the first reads is by `db`. */
async function wordys(db: D1Database, me: Player, period = 'today') {
  const asked = { who: 'all', game: 'wordy', period };
  const read = await DB.batch(boardReads(DB, byId(me), asked, Date.now()));
  return leaderboard(db, me, asked, Date.now(), read);
}
const points = ({ rows }: Leaderboard) => rows.map((row) => row.points);
const ranks = ({ rows }: Leaderboard) => rows.map((row) => row.rank);

test('a station has its own, and nobody outside a DSP sees it before it is verified', async () => {
  const here = await dspOf([60, 40]);
  const near = await dspOf([80, 60]);
  await dspOf([90], { verified: true, station: 'DKL2' });
  const fresh = await dspOf([100, 10], {});
  const [me] = here.players;

  const station = await board(me!, 'station/wordy/today');
  expect(points(station)).toEqual([80, 60, 60, 40]);
  expect(ranks(station)).toEqual([1, 2, 2, 4]);
  // Someone level with others comes first of them.
  expect(station.rows[1]).toMatchObject({ me: true, sub: here.code });
  expect(station.mine).toBeNull();
  expect(points(await board(me!, 'all/wordy/month'))).toEqual([90, 80, 60, 60, 40]);
  expect(points(await board(me!, 'all/overall/all'))).toEqual([90, 80, 60, 60, 40]);

  const outside = await board(fresh.players[0]!, 'station/wordy/today');
  expect(points(outside)).toEqual([80, 60, 60, 40]);
  expect(outside.mine).toEqual({ name: expect.any(String), sub: fresh.code, me: true });
  expect(points(await board(fresh.players[0]!, 'dsp/wordy/today'))).toEqual([100, 10]);

  // Someone removed is on none of them.
  await near.players[0]!.post(`/api/players/${near.players[1]!.id}/remove`);
  at('2030-01-10T20:02:00Z');
  expect(points(await board(me!, 'station/wordy/today'))).toEqual([80, 60, 40]);
  const none = ['dsp/chess/today', 'dsp/wordy/week', 'all/wordy/constructor', 'mine/wordy/today'];
  for (const address of none) expect((await board(me!, address)).status).toBe(404);
});

test('a board is made again once a minute, and shows whoever looks as they are now', async () => {
  const { players } = await dspOf([10, 20]);
  const [me, mate] = players as [Browser, Browser];
  expect(points(await board(me, 'all/wordy/today'))).toEqual([20, 10]);
  await earn(me, 'wordy', 50, PERIODS);
  await earn(mate, 'wordy', 5, PERIODS);
  at('2030-01-10T20:00:59Z');
  const soon = await board(me, 'all/wordy/today');
  expect(points(soon)).toEqual([60, 20]);
  expect(soon.rows[0]).toMatchObject({ rank: 1, me: true });
  at('2030-01-10T20:01:00Z');
  const seen = await Promise.all([1, 2, 3].map(() => board(mate, 'all/wordy/today')));
  for (const each of seen) expect(each.rows.find(({ me }) => me)).toMatchObject({ points: 25 });
  expect(points(await board(mate, 'all/wordy/today'))).toEqual([60, 25]);
});

test('someone gone is not on a board made hours ago, however many ask for it at once', async () => {
  const { players } = await dspOf([10, 20, 0]);
  const [owner, gone, mate] = players as [Browser, Browser, Browser];
  expect(points(await board(owner, 'all/wordy/all'))).toEqual([20, 10]);
  await owner.post(`/api/players/${gone.id}/remove`);
  at('2030-01-11T06:00:00Z');
  const seen = await Promise.all([1, 2, 3].map(() => board(owner, 'all/wordy/all')));
  expect(seen.map(points)).toEqual([[10], [10], [10]]);

  // Nor for one who asks while another is making it.
  const { me } = await owner.today();
  await owner.post('/api/me', { username: 'renamed' });
  at('2030-01-11T07:00:00Z');
  const names: string[] = [];
  const making = meanwhile(async () => {
    const { rows } = await board(mate, 'all/wordy/all');
    names.push(...rows.map(({ name }) => name));
  });
  await wordys(making, me, 'all');
  expect(names).toEqual(['renamed']);
});

test('an all-time board is made again every five minutes', async () => {
  const { players } = await dspOf([10, 20]);
  const [me, mate] = players as [Browser, Browser];
  await board(me, 'all/wordy/all');
  await earn(mate, 'wordy', 30, PERIODS);
  at('2030-01-10T20:04:59Z');
  expect(points(await board(me, 'all/wordy/all'))).toEqual([20, 10]);
  at('2030-01-10T20:05:00Z');
  expect(points(await board(me, 'all/wordy/all'))).toEqual([50, 10]);
});

test('a board that was ended while it was being made is not kept', async () => {
  const { players } = await dspOf([10]);
  const { me } = await players[0]!.today();
  // The platform owner acts just after the scores are read.
  const slow = meanwhile(() => DB.prepare('DELETE FROM boards').run());
  expect(points(await wordys(slow, me))).toEqual([10]);
  expect((await DB.prepare('SELECT * FROM boards').all()).results).toEqual([]);
});

test('the first making of a board is kept, though others began one meanwhile', async () => {
  const { players } = await dspOf([10]);
  const { me } = await players[0]!.today();
  // Everyone else who asked is still waiting when the first has it.
  const stopped = meanwhile(() => Promise.reject(new Error('stopped')));
  const busy = meanwhile(() => wordys(stopped, me).catch(() => undefined));
  await wordys(busy, me);
  const saved = await DB.prepare('SELECT data FROM boards').first<{ data: string }>();
  expect(JSON.parse(saved!.data)).toMatchObject({ count: 1 });
});

test('past the fiftieth, a player still sees their place', async () => {
  const { players } = await dspOf([5, 5, 3]);
  const many = await makeDsp({ verified: true });
  await DB.batch([
    DB.prepare(
      `INSERT INTO players (dsp, username, password, created_at)
       SELECT ?, 'many' || value, '', 0 FROM json_each(?)`,
    ).bind(many.id, JSON.stringify(Array.from({ length: 60 }, (_, i) => i))),
    DB.prepare(
      `INSERT INTO scores (player, period, game, points, share)
       SELECT id, '${DAY}', 'wordy', 10 + id % 7, 1 FROM players WHERE dsp=?`,
    ).bind(many.id),
  ]);
  const [first, , last] = players as [Browser, Browser, Browser];
  const board1 = await board(first, 'all/wordy/today');
  expect(board1.rows).toHaveLength(50);
  expect(board1.mine).toMatchObject({ rank: 61, points: 5, me: true });
  expect((await board(last, 'all/wordy/today')).mine).toMatchObject({ rank: 63, points: 3 });
  const idle = await makePlayer(many.id);
  const { mine } = await board(idle, 'all/wordy/today');
  expect(mine).toMatchObject({ me: true });
  expect(mine).not.toHaveProperty('rank');
});

test('DSPs are ranked by the average of their best five', async () => {
  const strong = await dspOf([90, 80, 70, 60, 50, 1]);
  const even = await dspOf([60, 60, 60, 60, 60]);
  const short = await dspOf([100, 100, 100, 100]);
  await dspOf([100, 100, 100, 100, 100], {});
  const seen = await board(even.players[0]!, 'teams/wordy/today');
  expect(seen.rows.map(({ name, points }) => [name, points])).toEqual([
    [strong.code, 70],
    [even.code, 60],
  ]);
  expect(seen.rows[1]).toMatchObject({ rank: 2, me: true });
  expect((await board(short.players[0]!, 'teams/wordy/today')).mine).toEqual({
    name: short.code,
    sub: short.code,
    me: true,
    scored: 4,
  });

  // What someone earned stays when they move, and only what they earn next goes to the other.
  const [, mover] = strong.players as [Browser, Browser];
  await mover.post('/api/move', { code: short.code, invite: short.invite });
  await earn(mover, 'wordy', 10, PERIODS);
  at('2030-01-10T20:02:00Z');
  const after = await board(mover, 'teams/wordy/today');
  expect(after.rows.map(({ name, points }) => [name, points])).toEqual([
    [short.code, 82],
    [strong.code, 70],
    [even.code, 60],
  ]);
});

test('a finished game says where it stands in the DSP, at the station and among all', async () => {
  await fillLists();
  // Wordy's most is 6, for the first guess.
  const here = await dspOf([0, 5, 9]);
  await dspOf([6, 7]);
  await dspOf([8], { verified: true, station: 'DKL2' });
  // Nobody is behind someone who isn't on the boards.
  const fresh = await dspOf([0, 9], {});
  await here.players[0]!.post(`/api/players/${here.players[2]!.id}/remove`);
  const play = async (player: Browser) => {
    const { games } = await player.today();
    const { word } = await drawn<{ word: string }>('wordy', DAY);
    const { board } = await player.move('wordy', 'guess', games.wordy!, 0, { word });
    return board.result;
  };
  const [me] = here.players as [Browser];
  const result = await play(me);
  expect(result).toMatchObject({ rank: 1, places: { station: 2, all: 3 } });
  expect((await me.today()).games.wordy!.result).toEqual(result);
  expect(await play(fresh.players[0]!)).toMatchObject({ rank: 2, places: null });
});
