import { env } from 'cloudflare:workers';
import { expect, test, vi } from 'vitest';
import { dayAt } from '../../src/worker/clock.ts';
import { lineOf, within } from '../../src/worker/limits.ts';
import { find } from '../../src/worker/routes.ts';
import { holderOf, signIn } from '../../src/worker/session.ts';
import { Browser, DB, mail, makeDsp, makePlayer } from './site.ts';

/** What `ask` is answered `times` over. A minute may turn meanwhile, and count from nothing again,
 * so to be refused for sure takes more than two minutes' worth. */
async function over(times: number, ask: (i: number) => Promise<{ status: number }>) {
  const statuses = new Set<number>();
  for (let i = 0; i < times; i++) statuses.add((await ask(i)).status);
  return [...statuses].sort();
}
/** Counts `times` over what `asked` costs, as nothing is refused in one minute. */
async function count(limit: RateLimit, key: string, times: number, asked: string) {
  for (let i = 0; i < times; i++) await within(limit, key, find(asked)!.cost);
}

test('two hundred people join from one address and begin to play in the same minute', async () => {
  const count200 = (asked: string, each = 1) => count(env.ADDRESS, 'a station', 200 * each, asked);
  await count200('GET /api/dsps/NLLG/abc234');
  // Every other one's first username is taken.
  await count200('POST /api/join', 1.5);
  await count200('GET /api/today');
  await count200('POST /api/games/wordy/guess', 3);
});

test('a player looks at every leaderboard and plays every game in the same minute', async () => {
  const mine = (times: number, asked: string) => count(env.PLAYER, 'quick', times, asked);
  await mine(3, 'GET /api/today');
  await mine(4 * 7 * 3, 'GET /api/boards/dsp/overall/today');
  await mine(40, 'POST /api/games/wordy/guess');
});

test('everyone is let in while nobody can be counted', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await within({ limit: () => Promise.reject(new Error('out of reach')) }, 'a station', 1);
  expect(log).toHaveBeenCalledOnce();
});

test('one address sends a few codes a minute, and all of them so many a day', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const browser = new Browser();
  const ask = (i: number) => browser.post('/api/email', { email: `many${i}@dsp.test` });
  expect(await over(15, ask)).toEqual([200, 429]);
  const sent = mail.length;
  expect(sent).toBeLessThan(15);
  // Nobody else at the address is kept from anything by it.
  expect(await browser.get('/api/today')).toMatchObject({ status: 401 });
  await DB.prepare("INSERT INTO codes VALUES ('the.rest@dsp.test', '', 0, 0, ?, ?)")
    .bind(dayAt(Date.now()), 999 - sent)
    .run();
  // Of three at once for the last one of the day, one is sent.
  const late = await Promise.all(
    [1, 2, 3].map((i) => new Browser().post('/api/email', { email: `late${i}@dsp.test` })),
  );
  expect(late.filter(({ status }) => status === 429)).toEqual(
    Array(2).fill({ status: 429, error: 'no_more_codes' }),
  );
  expect(mail).toHaveLength(sent + 1);
  expect(log).toHaveBeenCalledTimes(2);
});

test('a player who asks for too much is refused, and the others at their address are not', async () => {
  const { id } = await makeDsp();
  const [busy, calm] = [await makePlayer(id, { role: 'manager' }), await makePlayer(id)];
  let asked = 0;
  busy.db = new Proxy(DB, {
    get: (db, name) => {
      asked++;
      return (db[name as keyof D1Database] as () => unknown).bind(db);
    },
  });
  const ask = async () => {
    const before = asked;
    const { status } = await busy.post('/api/invite');
    // What is refused costs nothing more.
    expect(asked > before).toBe(status === 200);
    return { status };
  };
  expect(await over(301, ask)).toEqual([200, 429]);
  const beside = new Browser(busy.address);
  beside.cookie = calm.cookie;
  expect((await beside.get('/api/today')).status).toBe(200);
});

test('an IPv6 address counts with those that begin like it', () => {
  const line = (address: string) =>
    lineOf(new Request('https://games.test', { headers: { 'cf-connecting-ip': address } }));
  expect(line('203.0.113.7')).toBe('203.0.113.7');
  expect(line('2001:db8:5:1:a:b:c:d')).toBe(line('2001:db8:5::9'));
  expect(line('2001:db8::1:2:3:4')).toBe(line('2001:db8::7'));
  expect(line('2001:db8:5::9')).not.toBe(line('2001:db8:6::9'));
});

test('of a body that is too long the rest is never read', async () => {
  let given = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(to) {
      given++;
      to.enqueue(new Uint8Array(3000).fill(120));
    },
  });
  const answer = await new Browser().fetch('/api/sign-in', { method: 'POST', body });
  expect(answer.status).toBe(413);
  expect(given).toBeLessThan(5);
});

test('a body is as long as its bytes, not its letters', async () => {
  const send = (letters: number) =>
    new Browser().post('/api/sign-in', { username: '’'.repeat(letters) });
  expect(await send(1500)).toMatchObject({ status: 413 });
  expect(await send(1000)).not.toMatchObject({ status: 413 });
});

test('a player stays signed in with their last hundred browsers', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const known = { id: player.id, password: '' };
  for (let i = 1; i < 100; i++) await signIn(DB, known, Date.now() + i);
  expect((await player.get('/api/today')).status).toBe(200);
  await signIn(DB, known, Date.now() + 100);
  expect((await player.get('/api/today')).status).toBe(401);
});

test('a phone in use stays signed in beside a browser that forgets each day', async () => {
  const phone = await makePlayer((await makeDsp()).id);
  vi.useFakeTimers({ toFake: ['Date'] });
  for (let day = 0; day < 40; day++) {
    vi.setSystemTime(Date.now() + 86_400_000);
    await signIn(DB, { id: phone.id, password: '' }, Date.now());
    expect((await phone.get('/api/today')).status, `day ${day}`).toBe(200);
  }
  vi.useRealTimers();
});

test("a player's browsers count together, and with nobody else's", async () => {
  const { id } = await makeDsp();
  const [one, other] = [await makePlayer(id), await makePlayer(id)];
  const { cookies } = await signIn(DB, { id: one.id, password: '' }, Date.now());
  const holder = (cookie: string) =>
    holderOf(new Request('https://games.test', { headers: { cookie } }));
  expect(holder(cookies[0]!.split(';')[0]!)).toBe(holder(one.cookie));
  expect(holder(other.cookie)).not.toBe(holder(one.cookie));
  // Nobody counts as someone else by saying they are.
  one.cookie = one.cookie.replace(holder(one.cookie), holder(other.cookie));
  expect((await one.get('/api/today')).status).toBe(401);
});

test('a DSP has five hundred players, and as many again removed from it', async () => {
  const { id, code, invite } = await makeDsp();
  const add = (count: number, removed: number | null) =>
    DB.prepare(
      `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<?1)
       INSERT INTO players (dsp, username, password, created_at, removed_at)
       SELECT ?2, 'many'||i||iif(?3 IS NULL, '', '_'), '', 0, ?3 FROM n`,
    )
      .bind(count, id, removed)
      .run();
  const join = (username: string, browser = new Browser()) =>
    browser.post('/api/join', { code, invite, username, password: 'drivers24' });
  const full = { status: 409, error: 'dsp_full' };
  await add(500, null);
  expect(await join('late')).toMatchObject(full);
  const elsewhere = await makePlayer((await makeDsp()).id);
  expect(await elsewhere.post('/api/move', { code, invite })).toMatchObject(full);
  await DB.prepare("UPDATE players SET removed_at=1 WHERE dsp=? AND username='many7'")
    .bind(id)
    .run();
  expect(await join('Many8')).toMatchObject({ error: 'username_taken', free: 'Many501' });
  const late = new Browser();
  expect((await join('late', late)).status).toBe(200);

  await add(499, 1);
  await DB.prepare("UPDATE players SET removed_at=1 WHERE dsp=? AND username='late'")
    .bind(id)
    .run();
  expect(await join('later')).toMatchObject(full);
  // Who was there before is no more than there were.
  expect(await late.post('/api/move', { code, invite })).toEqual({ status: 200 });
});

test('of many who join or move at once, as many get in as there is room for', async () => {
  const { id, code, invite } = await makeDsp();
  await DB.prepare(
    `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<498)
     INSERT INTO players (dsp, username, password, created_at) SELECT ?, 'many'||i, '', 0 FROM n`,
  )
    .bind(id)
    .run();
  const elsewhere = await makeDsp();
  const movers = [await makePlayer(elsewhere.id), await makePlayer(elsewhere.id)];
  const answers = await Promise.all([
    ...movers.map((mover) => mover.post('/api/move', { code, invite })),
    ...['one', 'two', 'three'].map((username) =>
      new Browser().post('/api/join', { code, invite, username, password: 'drivers24' }),
    ),
  ]);
  const refused = answers.filter(({ status }) => status !== 200);
  expect(refused).toEqual(Array(3).fill({ status: 409, error: 'dsp_full' }));
  const { results } = await DB.prepare('SELECT count(*) AS here FROM players WHERE dsp=?')
    .bind(id)
    .all();
  expect(results).toEqual([{ here: 500 }]);
});
