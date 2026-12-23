import { env } from 'cloudflare:workers';
import { createScheduledController } from 'cloudflare:test';
import { beforeEach, expect, test, vi } from 'vitest';
import { move } from '../../src/worker/accounts.ts';
import worker from '../../src/worker/index.ts';
import { signIn } from '../../src/worker/session.ts';
import { Browser, DB, mail, makeDsp, makePlayer } from './site.ts';

const at = (time: string) => vi.setSystemTime(time);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2030-01-10T20:00:00Z');
});

const count = async (from: string, ...given: unknown[]) =>
  (await DB.prepare(`SELECT count(*) AS n FROM ${from}`)
    .bind(...given)
    .first<{ n: number }>())!.n;

/** Proves an address with the code it is sent. */
async function prove(browser: Browser, email: string) {
  expect(await browser.post('/api/email', { email })).toEqual({ status: 200 });
  const code = mail[0]!.subject.slice(0, 6);
  return browser.post('/api/email/check', { email, code });
}
const maria = { username: 'speedy42', password: 'drivers24', first: 'Maria', last: 'Gomez' };
let claims = 0;
/** Claims a DSP, as whoever starts one does. */
async function claim(browser: Browser, dsp: object = {}) {
  const email = `owner${++claims}@dsp.test`;
  const { pass } = await prove(browser, email);
  const code = `NL${claims}`;
  const said = { pass, name: 'Northline Logistics', code, station: 'dnx4', ...maria, ...dsp };
  return { email, code, answer: await browser.post('/api/claim', said) };
}
const inviteOf = async (owner: Browser) => String((await owner.get('/api/players')).invite);

test('a DSP is claimed with an emailed code, and its people join by its link', async () => {
  const owner = new Browser();
  const { code, email } = await claim(owner, { code: ' nllg ' });
  expect(mail[0]).toMatchObject({ to: email, subject: expect.stringMatching(/^\d{6} is your/) });
  const { me } = await owner.today();
  expect(me).toMatchObject({ username: 'speedy42', first: 'Maria', role: 'owner', removed: false });
  expect(me.dsp).toMatchObject({
    code: 'NLLG',
    name: 'Northline Logistics',
    station: 'DNX4',
    verified: false,
  });
  expect(code).not.toBe('NLLG');

  const invite = await inviteOf(owner);
  const driver = new Browser();
  expect(await driver.get(`/api/dsps/nllg/${invite}`)).toMatchObject({ status: 200, code: 'NLLG' });
  expect(await driver.get('/api/dsps/nllg/wrong')).toMatchObject({
    status: 404,
    error: 'no_invite',
  });
  const joining = { code: 'nllg', invite, username: 'Speedy42', password: 'drivers24' };
  expect(await driver.post('/api/join', joining)).toMatchObject({
    status: 409,
    error: 'username_taken',
    free: 'Speedy43',
  });
  await driver.post('/api/join', { ...joining, username: 'boxedin' });
  const { me: them } = await driver.today();
  expect(them).toMatchObject({ username: 'boxedin', role: 'player' });
  // The site's pages read who it is from this one.
  expect(driver.cookie).toMatch(new RegExp(`; signed-in=${them.id};`));

  // A new link ends the old one.
  await owner.post('/api/invite');
  const late = await new Browser().post('/api/join', { ...joining, username: 'toolate' });
  expect(late).toMatchObject({ status: 404, error: 'no_invite' });
});

test("a link goes on working after its DSP's short code changes, however it is typed", async () => {
  const owner = new Browser();
  const { code } = await claim(owner);
  const { invite } = (await owner.today()).me.dsp;
  await owner.post('/api/dsp', { code: 'NEWCODE', name: 'Northline', station: 'DNX4' });
  const driver = new Browser();
  const typed = invite!.toUpperCase();
  expect(await driver.get(`/api/dsps/${code}/${typed}`)).toMatchObject({ code: 'NEWCODE' });
  const joined = await driver.post('/api/join', { code, invite: typed, ...maria, username: 'new' });
  // Whoever may not invite isn't told the link.
  expect(joined).toMatchObject({
    status: 200,
    me: { role: 'player', dsp: { code: 'NEWCODE', invite: null } },
  });
});

test('a username someone has gets one that is free and may be used', async () => {
  const { code, invite } = await makeDsp();
  const join = (username: string) =>
    new Browser().post('/api/join', { code, invite, username, password: 'drivers24' });
  const names = {
    Dan: 'Dan2',
    Dan2026: 'Dan2027',
    '009': '010',
    // Past what a number holds exactly.
    '9007199254740992': '9007199254740993',
    Christopher_Lees: 'Christopher_Lee2',
    abc9999999999999: 'abc9999999910000',
  };
  for (const [username, free] of Object.entries(names)) {
    expect((await join(username)).status).toBe(200);
    expect(await join(username)).toMatchObject({ error: 'username_taken', free });
    expect((await join(free)).status).toBe(200);
  }
});

test('a code that is held goes to nobody else, and whose it is can be asked about', async () => {
  const first = await claim(new Browser());
  const other = new Browser();
  const second = await claim(other, { code: first.code });
  expect(second.answer).toMatchObject({ status: 409, error: 'code_taken' });
  const { pass } = await (async () => {
    at('2030-01-10T20:02:00Z');
    return prove(other, second.email);
  })();
  await other.post('/api/claim/dispute', { pass, code: first.code });
  await other.post('/api/claim/dispute', { pass, code: first.code });
  expect(await count("reports WHERE kind='dsp' AND detail=?", second.email)).toBe(1);
  // Which it is told before the rest is asked for.
  const check = (code: string, name = 'Crestview') =>
    other.post('/api/claim/check', { name, code, station: 'DNX4' });
  expect(await check(first.code)).toMatchObject({ status: 409, error: 'code_taken' });
  // An address of the site's own is nobody's.
  for (const page of ['profile', 'invite'])
    expect(await check(page)).toMatchObject({ status: 422, error: 'bad_code' });
  expect(await check('CRVO', '')).toMatchObject({ status: 422, error: 'invalid_name' });
  expect(await check('CRVO')).toEqual({ status: 200 });
  // The same address may go on to claim one that is free.
  expect(
    await other.post('/api/claim', {
      pass,
      name: 'Crestview',
      code: 'CRVO',
      station: 'DNX4',
      ...maria,
    }),
  ).toMatchObject({ status: 200, me: { role: 'owner', dsp: { code: 'CRVO' } } });
  // Its pass worked once.
  expect(
    await other.post('/api/claim', {
      pass,
      name: 'Again',
      code: 'CRV2',
      station: 'DNX4',
      ...maria,
    }),
  ).toMatchObject({ error: 'code_expired' });
});

test('a code and what it proves work once, however many ask at the same time', async () => {
  const browser = new Browser();
  const email = 'hurried@dsp.test';
  await browser.post('/api/email', { email });
  const code = mail[0]!.subject.slice(0, 6);
  const together = <T>(ask: (i: number) => Promise<T>) => Promise.all([0, 1, 2].map(ask));
  const passes = await together(() => new Browser().post('/api/email/check', { email, code }));
  const [proven] = passes.filter(({ status }) => status === 200);
  expect(passes.map(({ status }) => status).sort()).toEqual([200, 422, 422]);
  const claimed = await together((i) =>
    new Browser().post('/api/claim', {
      ...maria,
      pass: proven!.pass,
      name: 'Hurried',
      code: `HUR${i}`,
      station: 'DNX4',
    }),
  );
  expect(claimed.map(({ status }) => status).sort()).toEqual([200, 422, 422]);
  expect(await count('players WHERE email=?', email)).toBe(1);
});

test('an emailed code takes five tries and a quarter of an hour, and is sent once a minute', async () => {
  const browser = new Browser();
  const email = 'careful@dsp.test';
  await browser.post('/api/email', { email });
  const code = mail[0]!.subject.slice(0, 6);
  expect(await browser.post('/api/email', { email })).toMatchObject({ error: 'too_many_codes' });
  const wrong = code === '000000' ? '000001' : '000000';
  for (let i = 0; i < 5; i++)
    expect(await browser.post('/api/email/check', { email, code: wrong })).toMatchObject({
      error: 'wrong_code',
    });
  expect(await browser.post('/api/email/check', { email, code })).toMatchObject({
    error: 'code_expired',
  });
  // One that is used up is no reason to wait.
  expect((await browser.post('/api/email', { email })).status).toBe(200);

  at('2030-01-10T20:01:01Z');
  await browser.post('/api/email', { email });
  const next = mail[0]!.subject.slice(0, 6);
  at('2030-01-10T20:17:00Z');
  expect(await browser.post('/api/email/check', { email, code: next })).toMatchObject({
    error: 'code_expired',
  });

  at('2030-01-10T20:18:00Z');
  const spaced = await (async () => {
    await browser.post('/api/email', { email });
    const sent = mail[0]!.subject.slice(0, 6);
    return browser.post('/api/email/check', {
      email: ' Careful@DSP.test',
      code: `${sent.slice(0, 3)} ${sent.slice(3)}`,
    });
  })();
  expect(spaced).toMatchObject({ status: 200, dsps: [] });
  // Whoever asks for it.
  const other = new Browser();
  at('2030-01-10T20:20:00Z');
  expect((await other.post('/api/email', { email })).status).toBe(200);
  at('2030-01-10T20:24:00Z');
  expect(await other.post('/api/email', { email })).toMatchObject({ error: 'no_more_codes' });
  at('2030-01-11T20:24:00Z');
  expect((await other.post('/api/email', { email })).status).toBe(200);
});

test('signing in takes the short code, username and password, and ten wrong ones make it wait', async () => {
  const { code } = await claim(new Browser());
  const browser = new Browser();
  // A phone's keyboard may leave a space after a word it finishes.
  const said = { code: `${code.toLowerCase()} `, username: 'SPEEDY42 ', password: 'drivers24' };
  expect(await browser.post('/api/sign-in', { ...said, code: 'NOPE' })).toMatchObject({
    error: 'no_dsp',
  });
  expect(await browser.post('/api/sign-in', { ...said, username: 'nobody' })).toMatchObject({
    error: 'no_player',
  });
  expect(await browser.post('/api/sign-in', { ...said, password: 'wrong' })).toMatchObject({
    error: 'wrong_password',
  });
  const signedIn = await browser.post('/api/sign-in', said);
  expect(signedIn.status).toBe(200);
  // With their day, which they would ask for next.
  const today = await browser.get('/api/today');
  expect(today).toMatchObject({ me: { username: 'speedy42' } });
  expect(signedIn).toEqual(today);
  await browser.post('/api/sign-out');
  expect(await browser.get('/api/today')).toMatchObject({ error: 'signed_out' });

  await DB.prepare(
    'UPDATE players SET tries=10, tried_at=? WHERE username=? AND dsp=(SELECT id FROM dsps WHERE code=?)',
  )
    .bind(Date.now(), 'speedy42', code)
    .run();
  expect(await browser.post('/api/sign-in', said)).toMatchObject({
    status: 429,
    error: 'too_many_tries',
  });
  at('2030-01-10T20:16:00Z');
  expect((await browser.post('/api/sign-in', said)).status).toBe(200);
});

test('a page left open for one player does nothing for the next to sign in', async () => {
  const { id } = await makeDsp();
  const [before, after] = [await makePlayer(id), await makePlayer(id)];
  const rename = (by: { id: number }) =>
    after.fetch('/api/me', {
      method: 'POST',
      headers: { 'x-player': String(by.id) },
      body: JSON.stringify({ username: `now${by.id}` }),
    });
  const refused = await rename(before);
  expect(refused.status).toBe(409);
  expect(await refused.json()).toEqual({ error: 'other_player' });
  expect((await rename(after)).status).toBe(200);
  // Nor does it sign them out.
  const headers = { 'x-player': String(before.id) };
  const out = await after.fetch('/api/sign-out', { method: 'POST', headers, body: '{}' });
  expect(out.status).toBe(409);
  expect((await after.today()).me.username).toBe(`now${after.id}`);
});

test('a password is reset by a link that works once, and signs the player out elsewhere', async () => {
  const owner = new Browser();
  const { code } = await claim(owner);
  const driver = new Browser();
  const invite = await inviteOf(owner);
  await driver.post('/api/join', { code, invite, username: 'boxedin', password: 'drivers24' });
  const { id } = (await driver.today()).me;
  const old = await owner.post(`/api/players/${id}/reset`);
  const link = await owner.post(`/api/players/${id}/reset`);
  const phone = new Browser();
  expect(await phone.get(`/api/resets/${String(old.token)}`)).toMatchObject({ error: 'no_reset' });
  const address = `/api/resets/${String(link.token)}`;
  expect(await phone.get(address)).toMatchObject({ username: 'boxedin', code });
  expect(await phone.post(address, { password: 'short' })).toMatchObject({
    error: 'invalid_password',
  });
  expect((await phone.post(address, { password: 'newdrivers' })).status).toBe(200);
  expect((await phone.today()).me.username).toBe('boxedin');
  expect(await driver.get('/api/today')).toMatchObject({ error: 'signed_out' });
  expect(await phone.post(address, { password: 'newdrivers' })).toMatchObject({
    error: 'no_reset',
  });

  const both = await owner.post(`/api/players/${id}/reset`);
  const used = [1, 2].map((n) =>
    new Browser().post(`/api/resets/${String(both.token)}`, { password: `newdrivers${n}` }),
  );
  expect((await Promise.all(used)).filter(({ status }) => status === 200)).toHaveLength(1);

  const late = await owner.post(`/api/players/${id}/reset`);
  at('2030-01-12T20:00:00Z');
  expect(await phone.get(`/api/resets/${String(late.token)}`)).toMatchObject({ error: 'no_reset' });

  // Whoever was signing in with the old password as it changed stays out.
  await expect(signIn(DB, { id, password: 'the old one' }, Date.now())).rejects.toMatchObject({
    code: 'wrong_password',
  });
});

test('a reset link ends when its player changes role or DSP, or goes', async () => {
  const [from, to] = await Promise.all([makeDsp(), makeDsp()]);
  const [owner, manager] = await Promise.all([
    makePlayer(from.id, { role: 'owner' }),
    makePlayer(from.id, { role: 'manager' }),
  ]);
  const linked = async () => {
    const player = await makePlayer(from.id);
    const { token } = await manager.post(`/api/players/${player.id}/reset`);
    const address = `/api/resets/${String(token)}`;
    expect((await new Browser().get(address)).status).toBe(200);
    return { player, address };
  };
  const [raised, moved, gone] = [await linked(), await linked(), await linked()];
  // Being a player again doesn't bring it back.
  for (const role of ['manager', 'player'])
    await owner.post(`/api/players/${raised.player.id}/role`, { role });
  await moved.player.post('/api/move', { code: to.code, invite: to.invite });
  await DB.prepare('DELETE FROM players WHERE id=?').bind(gone.player.id).run();
  expect((await makePlayer(from.id)).id).toBeGreaterThan(gone.player.id);
  for (const { address } of [raised, moved, gone])
    expect(await new Browser().post(address, { password: 'newdrivers' })).toMatchObject({
      error: 'no_reset',
    });
});

test('an owner sets a new password by the address they claimed with', async () => {
  const { code, email } = await claim(new Browser());
  at('2030-01-10T20:05:00Z');
  const browser = new Browser();
  const { pass, dsps } = await prove(browser, email);
  expect(dsps).toEqual([{ code, name: 'Northline Logistics', username: 'speedy42' }]);
  const other = await claim(new Browser());
  expect(
    await browser.post('/api/email/reset', { pass, code: other.code, password: 'newdrivers' }),
  ).toMatchObject({ status: 409 });
  expect(
    (await browser.post('/api/email/reset', { pass, code, password: 'newdrivers' })).status,
  ).toBe(200);
  expect((await browser.today()).me.role).toBe('owner');
});

test('changing a password takes the old one, and keeps this browser signed in', async () => {
  const [here, there] = [new Browser(), new Browser()];
  const { code } = await claim(here);
  await there.post('/api/sign-in', { code, ...maria });
  const change = (password: string, next = 'newdrivers') =>
    here.post('/api/me/password', { password, next });
  expect(await change('wrong')).toMatchObject({ error: 'wrong_password' });
  expect(await change('drivers24', 'short')).toMatchObject({ error: 'invalid_next' });
  expect(await change('drivers24')).toEqual({ status: 200 });
  expect((await here.today()).me.username).toBe('speedy42');
  expect(await there.get('/api/today')).toMatchObject({ error: 'signed_out' });
});

test('someone at a signed-in browser has ten tries at its password, as anyone has', async () => {
  const browser = new Browser();
  const { code } = await claim(browser);
  const change = (password: string) =>
    browser.post('/api/me/password', { password, next: 'newdrivers' });
  await DB.prepare(
    'UPDATE players SET tries=9, tried_at=? WHERE dsp=(SELECT id FROM dsps WHERE code=?)',
  )
    .bind(Date.now(), code)
    .run();
  expect(await change('wrong')).toMatchObject({ status: 422, error: 'wrong_password' });
  expect(await change('drivers24')).toMatchObject({ status: 429, error: 'too_many_tries' });
  at('2030-01-10T20:16:00Z');
  expect(await change('drivers24')).toEqual({ status: 200 });
});

test('an owner manages everyone, a manager only players, and a player nobody', async () => {
  const dsp = await makeDsp();
  const [owner, manager, other, player] = await Promise.all([
    makePlayer(dsp.id, { role: 'owner' }),
    makePlayer(dsp.id, { role: 'manager' }),
    makePlayer(dsp.id, { role: 'manager' }),
    makePlayer(dsp.id),
  ]);
  const stranger = await makePlayer((await makeDsp()).id, { role: 'owner' });
  const refused = { status: 403, error: 'forbidden' };
  for (const act of ['username', 'reset', 'remove']) {
    const on = (who: { id: number }) => `/api/players/${who.id}/${act}`;
    const sent = { username: `name_${act}` };
    for (const who of [owner, other, manager])
      expect(await manager.post(on(who), sent)).toMatchObject(refused);
    expect(await player.post(on(manager), sent)).toMatchObject(refused);
    expect(await player.post(on(player), sent)).toMatchObject(refused);
    expect(await owner.post(on(owner), sent)).toMatchObject(refused);
    expect(await stranger.post(on(player), sent)).toMatchObject({ status: 404 });
  }
  expect(await manager.post(`/api/players/${player.id}/role`, { role: 'manager' })).toMatchObject(
    refused,
  );
  expect(await manager.post(`/api/players/${player.id}/owner`)).toMatchObject(refused);
  for (const path of ['/api/dsp', '/api/dsp/delete'])
    expect(await manager.post(path)).toMatchObject(refused);
  expect(await player.get('/api/players')).toMatchObject(refused);
  expect(await player.post('/api/invite')).toMatchObject(refused);
  expect(await owner.post(`/api/players/${player.id}/role`, { role: 'owner' })).toMatchObject({
    status: 400,
  });

  expect(
    (await manager.post(`/api/players/${player.id}/username`, { username: 'backroads' })).status,
  ).toBe(200);
  expect((await owner.post(`/api/players/${other.id}/role`, { role: 'player' })).status).toBe(200);
  const listed = (await manager.get('/api/players')).players as {
    id: number;
    role: string;
    username: string;
  }[];
  expect(listed.find(({ id }) => id === player.id)).toMatchObject({
    username: 'backroads',
    role: 'player',
  });
  expect(listed.find(({ id }) => id === other.id)).toMatchObject({ role: 'player' });
});

test('handing a DSP over takes the password, and leaves its owner a manager', async () => {
  const owner = new Browser();
  await claim(owner);
  const { me } = await owner.today();
  const dsp = await DB.prepare('SELECT dsp FROM players WHERE id=?')
    .bind(me.id)
    .first<{ dsp: number }>();
  const next = await makePlayer(dsp!.dsp);
  const address = `/api/players/${next.id}/owner`;
  expect(await owner.post(address, { password: 'wrong' })).toMatchObject({
    error: 'wrong_password',
  });
  expect(await owner.post('/api/me/delete', { password: 'drivers24' })).toMatchObject({
    error: 'owner',
  });
  // Handed to two at once, it goes to one.
  const both = [next, await makePlayer(dsp!.dsp)].map(({ id }) =>
    owner.post(`/api/players/${id}/owner`, { password: 'drivers24' }),
  );
  expect((await Promise.all(both)).filter(({ status }) => status === 200)).toHaveLength(1);
  expect(await count("players WHERE dsp=? AND role='owner'", dsp!.dsp)).toBe(1);
  expect((await owner.today()).me.role).toBe('manager');
  expect(await owner.post('/api/me/delete', { password: 'drivers24' })).toEqual({ status: 200 });
  expect(await count('players WHERE id=?', me.id)).toBe(0);
});

test('someone removed may only move, and what they earned stays with the DSP they earned it for', async () => {
  const [from, to] = await Promise.all([makeDsp(), makeDsp()]);
  const [owner, taken, player] = await Promise.all([
    makePlayer(from.id, { role: 'owner' }),
    makePlayer(to.id),
    makePlayer(from.id),
  ]);
  const earn = (points: number) =>
    DB.prepare(
      `INSERT INTO scores (player, period, game, points, share) VALUES (?1, 'all', 'wordy', ?2, ?2)
       ON CONFLICT DO UPDATE SET points=points+excluded.points`,
    )
      .bind(player.id, points)
      .run();
  await earn(10);
  await owner.post(`/api/players/${player.id}/remove`);
  expect(await player.get('/api/today')).toMatchObject({ error: 'signed_out' });
  await DB.prepare('INSERT INTO sessions VALUES (?, ?, ?)')
    .bind('unused', player.id, Date.now())
    .run();
  const back = await makePlayer(from.id);
  await DB.prepare('UPDATE sessions SET player=? WHERE player=?').bind(player.id, back.id).run();
  player.cookie = back.cookie;
  expect(await player.get('/api/today')).toMatchObject({ error: 'removed', me: { removed: true } });

  const link = { code: to.code, invite: to.invite };
  const { me } = await taken.today();
  expect(await player.post('/api/move', { ...link, username: me.username })).toMatchObject({
    error: 'username_taken',
  });
  expect(await player.post('/api/move', link)).toEqual({ status: 200 });
  expect((await player.today()).me).toMatchObject({ removed: false, dsp: { code: to.code } });
  await earn(5);
  await player.post('/api/move', { code: from.code, invite: from.invite });
  const { results } = await DB.prepare(
    'SELECT dsp, points FROM moved WHERE player=? ORDER BY points',
  )
    .bind(player.id)
    .all();
  expect(results).toEqual([
    { dsp: to.id, points: 5 },
    { dsp: from.id, points: 10 },
  ]);
  // An owner is told so at once, though someone there has their username.
  await owner.post('/api/me', { username: 'speedy42' });
  await taken.post('/api/me', { username: 'speedy42' });
  expect(await owner.post('/api/move', link)).toMatchObject({ error: 'owner' });

  // A DSP deleted since takes none of it along to the next.
  await DB.prepare('DELETE FROM dsps WHERE id=?').bind(to.id).run();
  await earn(1);
  const last = await makeDsp();
  await player.post('/api/move', { code: last.code, invite: last.invite });
  expect(
    await DB.prepare('SELECT dsp, points FROM moved WHERE player=? ORDER BY points')
      .bind(player.id)
      .all(),
  ).toMatchObject({
    results: [
      { dsp: to.id, points: 5 },
      { dsp: from.id, points: 11 },
    ],
  });
});

test.each([
  ['it is deleted', 'DELETE FROM dsps WHERE id=?'],
  ['its invite is replaced', "UPDATE dsps SET invite='new' WHERE id=?"],
])('someone on their way to a DSP as %s is told so, and stays', async (_, happens) => {
  const [from, to] = await Promise.all([makeDsp(), makeDsp()]);
  const player = await makePlayer(from.id);
  const { me } = await player.today();
  // Just before the move is written.
  const batch = async (writes: D1PreparedStatement[]) => {
    await DB.prepare(happens).bind(to.id).run();
    return DB.batch(writes);
  };
  const db = { prepare: DB.prepare.bind(DB), batch } as unknown as D1Database;
  await expect(move(db, me, { ...to }, Date.now())).rejects.toMatchObject({
    code: 'no_invite',
  });
  expect((await player.today()).me.dsp.code).toBe(from.code);
});

test("an unverified DSP changes its name at once, and a verified one's waits", async () => {
  const [fresh, known] = await Promise.all([makeDsp(), makeDsp({ verified: true })]);
  const [one, other] = await Promise.all([
    makePlayer(fresh.id, { role: 'owner' }),
    makePlayer(known.id, { role: 'owner' }),
  ]);
  const said = { code: 'edt1', name: "Bo & Sons' Delivery", station: 'dkl2' };
  expect(await one.post('/api/dsp', said)).toMatchObject({ waiting: false });
  expect((await one.today()).me.dsp).toMatchObject({ code: 'EDT1', station: 'DKL2' });
  expect(await other.post('/api/dsp', said)).toMatchObject({ error: 'code_taken' });
  expect(await other.post('/api/dsp', { ...said, code: 'EDT2' })).toMatchObject({ waiting: true });
  expect((await other.today()).me.dsp).toMatchObject({ code: known.code });
  expect(await other.get('/api/players')).toMatchObject({
    wanted: { code: 'EDT2', station: 'DKL2' },
  });
});

test('names that would be trouble are refused, and doubtful ones are let through for a look', async () => {
  const { id } = await makeDsp();
  const player = await makePlayer(id);
  const rename = (username: unknown, more = {}) => player.post('/api/me', { username, ...more });
  for (const username of ['ab', 'a'.repeat(17), 'two words', 'dash-ed', 'émile', 7, undefined])
    expect(await rename(username)).toMatchObject({ status: 422, error: 'invalid_username' });
  for (const username of ['fuckface', 'f_u_c_k_99', 'sh1thead'])
    expect(await rename(username)).toMatchObject({ status: 422, error: 'bad_username' });
  expect(await rename('fine_name', { first: '<b>' })).toMatchObject({ error: 'invalid_first' });
  expect((await rename('fine_name', { first: 'Zoë', last: "O'Neil-Smith" })).status).toBe(200);
  // Names people have, that hold or sound like what is refused.
  for (const username of ['dickson7', 'j_cummings', 'Harshit', 'fagan_22', 'fukuda'])
    expect((await rename(username)).status, username).toBe(200);
  await DB.prepare('DELETE FROM reports WHERE player=?').bind(player.id).run();
  expect((await rename('glassc0ck')).status).toBe(200);
  expect(await count("reports WHERE kind='username' AND player=?", player.id)).toBe(1);

  const owner = await makePlayer((await makeDsp()).id, { role: 'owner' });
  for (const code of ['wordy', 'API', 'x', 'has space'])
    expect(
      (await owner.post('/api/dsp', { code, name: 'Fine', station: 'DNX4' })).status,
    ).toBeGreaterThan(400);
});

test('a doubtful name taken on the way to another DSP is put up for a look too', async () => {
  const [from, to] = await Promise.all([makeDsp(), makeDsp()]);
  const player = await makePlayer(from.id);
  const link = { code: to.code, invite: to.invite };
  expect(await player.post('/api/move', { ...link, username: 'glassc0ck' })).toEqual({
    status: 200,
  });
  expect(await count("reports WHERE kind='username' AND player=?", player.id)).toBe(1);
});

test('each night ends what nobody came back for', async () => {
  const [late, known] = [await makeDsp(), await makeDsp({ verified: true })];
  // More than are ended at once.
  const idle: number[] = [];
  for (let i = 0; i < 12; i++) idle.push((await makeDsp()).id);
  // Nobody has played there yet, but someone moved there this week.
  const mover = await makePlayer(known.id);
  at('2030-04-05T20:00:00Z');
  expect(await mover.post('/api/move', { code: late.code, invite: late.invite })).toEqual({
    status: 200,
  });
  const gone = await makePlayer(known.id);
  await DB.prepare('UPDATE players SET removed_at=? WHERE id=?')
    .bind(Date.parse('2030-01-10T00:00:00Z'), gone.id)
    .run();
  const night = (scheduledTime: string) =>
    worker.scheduled(createScheduledController({ scheduledTime: new Date(scheduledTime) }), env);
  await night('2030-04-09T08:10:00Z');
  for (const id of idle) expect(await count('dsps WHERE id=?', id)).toBe(0);
  expect(await count('dsps WHERE id=?', late.id)).toBe(1);
  expect(await count('dsps WHERE id=?', known.id)).toBe(1);
  expect(await count('players WHERE id=?', gone.id)).toBe(1);
  await night('2030-04-11T08:10:00Z');
  expect(await count('players WHERE id=?', gone.id)).toBe(0);
});
