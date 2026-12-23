import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Overview } from '../../src/api.ts';
import { move, moveReads } from '../../src/worker/plays.ts';
import { byId } from '../../src/worker/session.ts';
import { digest } from '../../src/worker/tokens.ts';
import { Browser, DB, drawn, earn, fillLists, makeDsp, makePlayer } from './site.ts';

const at = (time: string) => vi.setSystemTime(time);
beforeAll(fillLists);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2030-01-10T20:00:00Z');
  await DB.batch(['dsps', 'boards', 'hidden'].map((table) => DB.prepare(`DELETE FROM ${table}`)));
});

/** The platform owner's browser, let in by a link as their own tools make one. */
async function platformOwner() {
  const token = `link${Math.random()}`;
  await DB.prepare("INSERT INTO admins VALUES (?, 'opening', ?)")
    .bind(await digest(token), Date.now() + 60_000)
    .run();
  const browser = new Browser();
  expect(await browser.post('/api/admin/open', { token })).toEqual({ status: 200 });
  return { browser, token };
}
const overview = async (browser: Browser) =>
  (await browser.get('/api/admin')) as unknown as Overview;
async function dspWith(count: number, made?: Parameters<typeof makeDsp>[0]) {
  const dsp = await makeDsp(made);
  const players = [await makePlayer(dsp.id, { role: 'owner' })];
  while (players.length < count) players.push(await makePlayer(dsp.id));
  return { ...dsp, players };
}
const points = async (browser: Browser, address: string) =>
  ((await browser.get(`/api/boards/${address}`)).rows as { points: number }[]).map(
    (row) => row.points,
  );

test('the platform owner is let in by a link that works once, for half a day', async () => {
  const { players } = await dspWith(1);
  for (const browser of [new Browser(), players[0]!]) {
    expect(await browser.get('/api/admin')).toMatchObject({ status: 401, error: 'not_admin' });
    expect(await browser.post('/api/admin/games/wordy', { shown: false })).toMatchObject({
      status: 401,
    });
  }
  const { browser, token } = await platformOwner();
  expect((await browser.get('/api/admin')).status).toBe(200);
  expect(await new Browser().post('/api/admin/open', { token })).toMatchObject({ status: 401 });
  // What the browser holds isn't a link itself.
  const held = browser.cookie.split('=')[1]!;
  expect(await new Browser().post('/api/admin/open', { token: held })).toMatchObject({
    status: 401,
  });
  at('2030-01-11T08:00:01Z');
  expect(await browser.get('/api/admin')).toMatchObject({ status: 401 });
});

test('a DSP with three players is put up to be verified, and is on the boards once it is', async () => {
  const [few, enough, other] = [await dspWith(2), await dspWith(3), await dspWith(3)];
  const [player] = enough.players as [Browser];
  await earn(player, 'wordy', 5, ['2030-01', 'all']);
  const { browser } = await platformOwner();
  const waiting = async () =>
    (await overview(browser)).dsps.filter((dsp) => dsp.waiting).map(({ id }) => id);
  expect((await waiting()).sort()).toEqual([enough.id, other.id].sort());

  expect(await points(player, 'all/wordy/all')).toEqual([]);
  const answer = async (id: number, verified: boolean) => {
    const seen = (await overview(browser)).dsps.find((dsp) => dsp.id === id);
    return browser.post(`/api/admin/dsps/${id}/verified`, { verified, seen });
  };
  await answer(enough.id, true);
  await answer(other.id, false);
  expect(await waiting()).toEqual([]);
  expect(await points(player, 'all/wordy/all')).toEqual([5]);
  await answer(enough.id, false);
  expect(await points(player, 'all/wordy/all')).toEqual([]);
  expect(await waiting()).toEqual([]);
  expect((await overview(browser)).dsps.find(({ id }) => id === few.id)).toMatchObject({
    players: 2,
    verified: false,
  });
});

test('a new name waits for an answer, and a short code can be given to someone else', async () => {
  const known = await dspWith(1, { verified: true });
  const [owner] = known.players as [Browser];
  const { browser } = await platformOwner();
  const ask = (code: string) =>
    owner.post('/api/dsp', { code, name: 'Northline', station: 'DKL2' });
  await ask('ASK1');
  const listed = async () => (await overview(browser)).dsps.find(({ id }) => id === known.id)!;
  expect((await listed()).wanted).toEqual({ code: 'ASK1', name: 'Northline', station: 'DKL2' });
  const answer = async (approved: boolean) =>
    browser.post(`/api/admin/dsps/${known.id}/wanted`, {
      approved,
      seen: (await listed()).wanted,
    });
  await answer(false);
  expect(await listed()).toMatchObject({ code: known.code, wanted: null });
  await ask('ASK2');
  await answer(true);
  expect(await listed()).toMatchObject({ code: 'ASK2', name: 'Northline', wanted: null });
  // An answer with nothing asked changes nothing.
  await answer(true);
  expect(await listed()).toMatchObject({ code: 'ASK2', station: 'DKL2' });

  const squatter = await dspWith(1);
  await browser.post(`/api/admin/dsps/${squatter.id}/code`, { code: 'was1' });
  expect((await squatter.players[0]!.today()).me.dsp.code).toBe('WAS1');
  expect(await browser.post(`/api/admin/dsps/${known.id}/code`, { code: 'WAS1' })).toMatchObject({
    status: 409,
    error: 'code_taken',
  });
});

test('a DSP is let be only what the platform owner saw it to be', async () => {
  const { id, code, players } = await dspWith(3);
  const [owner] = players as [Browser];
  const { browser } = await platformOwner();
  const ask = (name: string) => owner.post('/api/dsp', { code, name, station: 'DNX4' });
  const listed = async () => (await overview(browser)).dsps.find((dsp) => dsp.id === id)!;
  const changed = { status: 409, error: 'changed' };

  const seen = await listed();
  await ask('Somebody Else');
  const verify = (as: object) =>
    browser.post(`/api/admin/dsps/${id}/verified`, { verified: true, seen: as });
  expect(await verify(seen)).toMatchObject(changed);
  expect(await listed()).toMatchObject({ name: 'Somebody Else', verified: false });
  expect(await verify(await listed())).toEqual({ status: 200 });

  await ask('Northline');
  const { wanted } = await listed();
  await ask('Somebody Else Again');
  const approve = (as: object | null) =>
    browser.post(`/api/admin/dsps/${id}/wanted`, { approved: true, seen: as });
  expect(await approve(wanted)).toMatchObject(changed);
  expect(await listed()).toMatchObject({
    name: 'Somebody Else',
    wanted: { name: 'Somebody Else Again' },
  });
});

test('a hidden game is shown to nobody, and what is left of a list is counted', async () => {
  const { players } = await dspWith(1);
  const { browser } = await platformOwner();
  expect((await players[0]!.today()).games).toHaveProperty('wordy');
  await browser.post('/api/admin/games/wordy', { shown: false });
  expect((await players[0]!.today()).games).not.toHaveProperty('wordy');
  // Nor does a page that has it open still.
  expect(
    await players[0]!.move('wordy', 'guess', { day: '2030-01-10' }, 0, { word: 'crane' }),
  ).toMatchObject({ error: 'no_game_today' });
  // A move that was being made as it was hidden isn't kept.
  await browser.post('/api/admin/games/wordy', { shown: true });
  const { me } = await players[0]!.today();
  const read = await DB.batch(moveReads(DB, byId(me), 'wordy', Date.now()));
  await browser.post('/api/admin/games/wordy', { shown: false });
  const sent = { day: '2030-01-10', turn: 0, word: 'crane' };
  await expect(
    move(DB, me, { game: 'wordy', name: 'guess' }, sent, Date.now(), read),
  ).rejects.toMatchObject({ code: 'moved' });
  expect((await DB.prepare('SELECT * FROM plays').all()).results).toEqual([]);
  const { games } = await overview(browser);
  expect(games.find(({ game }) => game === 'wordy')).toMatchObject({ shown: false, left: 18 });
  expect(games.find(({ game }) => game === 'huey')).toMatchObject({ shown: true, left: null });
  await browser.post('/api/admin/games/wordy', { shown: true });
  expect((await players[0]!.today()).games).toHaveProperty('wordy');
  expect(await browser.post('/api/admin/games/chess', { shown: true })).toMatchObject({
    status: 404,
  });
});

test('three perfect days in a row are reported, and their scores can be removed', async () => {
  const { players } = await dspWith(2, { verified: true });
  const [lucky, mate] = players as [Browser, Browser];
  const { browser } = await platformOwner();
  const reports = async () => (await overview(browser)).reports;
  for (const day of ['2030-01-10', '2030-01-11', '2030-01-12']) {
    expect(await reports()).toEqual([]);
    at(`${day}T20:00:00Z`);
    const { games } = await lucky.today();
    const { word } = await drawn<{ word: string }>('wordy', day);
    await lucky.move('wordy', 'guess', games.wordy!, 0, { word });
    browser.cookie = (await platformOwner()).browser.cookie;
  }
  await earn(lucky, 'vault', 10, ['2030-01', 'all'], 70);
  await earn(mate, 'wordy', 4, ['2030-01', 'all'], 67);
  const [report] = await reports();
  expect(report).toMatchObject({ kind: 'scores', detail: 'wordy', days: 3, player: lucky.id });
  expect(await points(lucky, 'all/overall/all')).toEqual([370, 67]);

  await browser.post(`/api/admin/reports/${report!.id}`, { remove: true });
  expect(await reports()).toEqual([]);
  expect(await points(lucky, 'all/wordy/all')).toEqual([4]);
  expect(await points(lucky, 'all/overall/all')).toEqual([70, 67]);
  expect(await points(lucky, 'dsp/overall/today')).toEqual([]);
  const { wordy } = (await lucky.today()).games;
  expect(wordy!.record).toMatchObject({ played: 3, streak: 0, points: 0 });
  expect(wordy!.result).toMatchObject({ rank: null, places: null });
});

test('scores removed as another day is finished take the totals with them', async () => {
  const { players } = await dspWith(1);
  const [player] = players as [Browser];
  const finish = async (day: string) => {
    at(`${day}T20:00:00Z`);
    await player.today();
    return { day, turn: 0, code: (await drawn<{ code: string }>('vault', day)).code };
  };
  for (const day of ['2030-01-10', '2030-01-11', '2030-01-12'])
    await player.post('/api/games/vault/guess', await finish(day));
  const sent = await finish('2030-01-13');
  const { me } = await player.today();
  const { browser } = await platformOwner();
  const [report] = (await overview(browser)).reports;
  // The platform owner acts just after the player's record is read.
  const read = await DB.batch(moveReads(DB, byId(me), 'vault', Date.now()));
  await browser.post(`/api/admin/reports/${report!.id}`, { remove: true });
  await expect(
    move(DB, me, { game: 'vault', name: 'guess' }, sent, Date.now(), read),
  ).rejects.toMatchObject({ code: 'moved' });
  const { board } = await player.move('vault', 'guess', sent, 0, sent);
  expect(board.record).toMatchObject({ streak: 1, points: 10, totals: { opened: 1 } });
});

test('a reported username is changed or let be, and anyone can be let set a password', async () => {
  const { id, players } = await dspWith(2);
  const [owner, player] = players as [Browser, Browser];
  const { browser } = await platformOwner();
  for (const one of players) await one.post('/api/me', { username: `glassc0ck${one.id}` });
  const reports = async () => (await overview(browser)).reports;
  const [first, second] = await reports();
  expect(first).toMatchObject({ kind: 'username', username: `glassc0ck${owner.id}` });
  await browser.post(`/api/admin/reports/${first!.id}`);
  await browser.post(`/api/admin/players/${second!.player}/username`, { username: 'glassware' });
  expect(await reports()).toEqual([]);
  expect((await player.today()).me.username).toBe('glassware');

  const listed = await browser.get(`/api/admin/dsps/${id}/players`);
  expect(listed.players).toHaveLength(2);
  expect(listed).not.toHaveProperty('invite');
  const { token } = await browser.post(`/api/admin/players/${owner.id}/reset`);
  expect((await new Browser().get(`/api/resets/${String(token)}`)).status).toBe(200);
  const log = await DB.prepare('SELECT action FROM admin_log ORDER BY id DESC LIMIT 2').all();
  expect(log.results).toEqual([{ action: 'reset' }, { action: 'username' }]);
});
