import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Mate, Overview, Player } from '../../src/api.ts';
import { forgetOld } from '../../src/worker/purge.ts';
import worker from '../../src/worker/index.ts';
import { lock } from '../../src/worker/passwords.ts';
import { Dashboard, signed, tell, ticketOf } from './dashboard.ts';
import { Browser, DB, earn, fillLists, makeDsp, makePlayer, testEnv } from './site.ts';

const MINUTE = 60_000;
const later = (by: number) => vi.setSystemTime(Date.now() + by);
beforeAll(fillLists);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime('2030-01-10T20:00:00Z');
  await DB.batch(
    ['dsps', 'dispatch_dsps', 'dispatch_codes', 'boards'].map((table) =>
      DB.prepare(`DELETE FROM ${table}`),
    ),
  );
});

const PASSWORD = 'drivers24';
/** Someone already here who has a password. */
async function withPassword(dsp: number, made?: Parameters<typeof makePlayer>[1]) {
  const browser = await makePlayer(dsp, made);
  await DB.prepare('UPDATE players SET password=? WHERE id=?')
    .bind(await lock(PASSWORD), browser.id)
    .run();
  const row = await playerOf(browser.id);
  return { id: browser.id, username: row!.username };
}
interface Kept {
  username: string;
  password: string;
  first_name: string;
  last_name: string;
  role: string;
  email: string | null;
  removed_at: number | null;
}
const playerOf = (id: number) =>
  DB.prepare('SELECT * FROM players WHERE id=?').bind(id).first<Kept>();
const dspOf = (code: string) =>
  DB.prepare('SELECT * FROM dsps WHERE code=?')
    .bind(code)
    .first<{ id: number; name: string; station: string; verified: 0 | 1; invite: string }>();
const codes = async () =>
  (await DB.prepare('SELECT code FROM dsps ORDER BY id').all<{ code: string }>()).results.map(
    ({ code }) => code,
  );
async function platformOwner() {
  const browser = new Browser();
  const answer = await browser.post('/api/dispatch/enter', { ticket: ticketOf({ kind: 'admin' }) });
  expect(answer).toEqual({ status: 200, admin: true });
  return browser;
}
const unlinked = async (browser: Browser) =>
  ((await browser.get('/api/admin')) as unknown as Overview).unlinked;

test('a member new here picks a username, and from then on a ticket lets them in', async () => {
  const at = new Dashboard();
  const maria = await at.member();
  const browser = new Browser();
  const { arrival, status } = await at.enter(maria, browser);
  expect(status).toBe(200);
  expect(arrival).toMatchObject({
    dsp: { code: at.code, name: 'Northline Logistics', station: 'DNX4' },
    username: 'maria_g',
    connects: false,
  });
  // Nobody is signed in by a ticket alone.
  expect(await browser.get('/api/today')).toMatchObject({ status: 401 });
  const { pass } = arrival!;
  const joined = await browser.post('/api/dispatch/join', { pass, username: 'speedy42' });
  expect(joined).toMatchObject({
    status: 200,
    me: {
      username: 'speedy42',
      first: 'Maria',
      last: 'G',
      hasPassword: false,
      home: `https://${at.code.toLowerCase()}.dashboard.test`,
      dsp: { code: at.code, linked: true, verified: true },
    },
  });
  expect(joined).toHaveProperty('games.wordy');
  expect((await browser.get('/api/today')).status).toBe(200);

  const other = new Browser();
  expect(await at.enter(maria, other)).toMatchObject({ status: 200, me: { username: 'speedy42' } });
  expect((await other.get('/api/today')).status).toBe(200);
  // What a pass made is made once.
  const again = await new Browser().post('/api/dispatch/join', { pass, username: 'another' });
  expect(again).toMatchObject({ status: 422, error: 'ticket_ended' });
});

test('a ticket that was changed, is old or is of other hands lets nobody in', async () => {
  const at = new Dashboard();
  const { member } = await at.player('speedy42');
  const enter = (ticket: unknown) => new Browser().post('/api/dispatch/enter', { ticket });
  const ended = { status: 422, error: 'ticket_ended' };
  const [payload, signature] = at.ticket(member).split('.') as [string, string];
  const other = Buffer.from(
    Buffer.from(payload, 'base64url').toString().replace(member.id, 'someone'),
  ).toString('base64url');
  for (const ticket of [
    undefined,
    '',
    payload,
    `${other}.${signature}`,
    `${payload}.${signature.slice(0, -1)}`,
    `${payload}.${signed(`ticket.${payload}`, 'another secret')}`,
    // Signed, but as something else.
    `${payload}.${signed(`sync.${payload}`)}`,
    `${payload}.${signed(`pass.${payload}`)}`,
    ticketOf({ kind: 'other', dsp: at.id, member: member.id }),
  ])
    expect(await enter(ticket), String(ticket)).toEqual(ended);

  const made = Date.now();
  const lasts = async (by: number) => {
    vi.setSystemTime(made + by);
    return (await enter(at.ticket(member, { at: made }))).status;
  };
  // A minute, and half of one that the two clocks may be apart.
  expect(await lasts(90_000)).toBe(200);
  expect(await lasts(90_001)).toBe(422);
  expect(await lasts(-30_000)).toBe(200);
  expect(await lasts(-30_001)).toBe(422);
});

test('a ticket is used once, also of two who use it at once', async () => {
  const at = new Dashboard();
  const { member } = await at.player('speedy42');
  const ticket = at.ticket(member);
  const enter = () => new Browser().post('/api/dispatch/enter', { ticket });
  const both = await Promise.all([enter(), enter()]);
  expect(both.map(({ status }) => status).sort()).toEqual([200, 422]);
  expect(await enter()).toMatchObject({ status: 422 });
  const owner = ticketOf({ kind: 'admin' });
  const open = () => new Browser().post('/api/dispatch/enter', { ticket: owner });
  expect((await Promise.all([open(), open()])).map(({ status }) => status).sort()).toEqual([
    200, 422,
  ]);
});

test('whoever is let in takes the place of the one before, also of the platform owner', async () => {
  const at = new Dashboard();
  const { member } = await at.player('speedy42');
  const newcomer = await at.member();
  const admin = async (browser: Browser) => (await browser.get('/api/admin')).status;
  const today = async (browser: Browser) => (await browser.get('/api/today')).status;
  const ticket = () => ticketOf({ kind: 'admin' });

  const browser = await platformOwner();
  expect(await admin(browser)).toBe(200);
  await at.enter(member, browser);
  expect([await admin(browser), await today(browser)]).toEqual([401, 200]);
  await browser.post('/api/dispatch/enter', { ticket: ticket() });
  expect([await admin(browser), await today(browser)]).toEqual([200, 401]);
  // One who still has to pick a username isn't anyone yet.
  const { arrival } = await at.enter(newcomer, browser);
  expect([await admin(browser), await today(browser)]).toEqual([401, 401]);
  await browser.post('/api/dispatch/enter', { ticket: ticket() });
  await browser.post('/api/dispatch/join', { pass: arrival!.pass, username: 'late' });
  expect([await admin(browser), await today(browser)]).toEqual([401, 200]);
  // Nor is the platform owner still there once someone signs in by themselves.
  const { id } = (await dspOf(at.code))!;
  const { username } = await withPassword(id);
  await browser.post('/api/dispatch/enter', { ticket: ticket() });
  await browser.post('/api/sign-in', { code: at.code, username, password: PASSWORD });
  expect([await admin(browser), await today(browser)]).toEqual([401, 200]);
  // The platform owner is let in again whenever they come, so not for long.
  const left = await platformOwner();
  later(61 * MINUTE);
  expect(await admin(left)).toBe(401);
});

test('a member is let in at their own DSP alone, and once it is linked', async () => {
  const [at, other] = [new Dashboard(), new Dashboard()];
  const { member } = await at.player('speedy42');
  await other.sync();
  // One it was never told of has no business there.
  expect(await other.enter(member)).toMatchObject({ status: 422, error: 'ticket_ended' });
  const unknown = new Dashboard();
  expect(await unknown.enter(member)).toMatchObject({ status: 409, error: 'dsp_waiting' });
});

test('only what Dispatch signed just now is taken from it', async () => {
  const at = new Dashboard();
  const refused = { status: 401, error: 'not_signed' };
  expect(await at.sync({ secret: 'another secret' })).toEqual(refused);
  expect(await at.sync({ at: Date.now() - 5 * MINUTE - 1 })).toEqual(refused);
  expect(await at.sync({ at: Date.now() + 5 * MINUTE + 1 })).toEqual(refused);
  // Not what was signed, and nothing that could be read either.
  expect(await at.sync({ body: '{"dsp":{"id":"other"},"gone":true}' })).toEqual(refused);
  expect(await at.sync({ body: 'not JSON' })).toEqual(refused);
  for (const path of ['sync', 'codes', 'progress'])
    expect(await new Browser().post(`/api/dispatch/${path}`, {})).toEqual(refused);
  expect(await codes()).toEqual([]);
  expect(await at.sync({ at: Date.now() - 5 * MINUTE })).toEqual({ status: 200, state: 'linked' });
  expect(await tell('sync', { dsp: { id: 'x' }, on: true })).toMatchObject({ status: 400 });
});

test('a site without the secret has none of these addresses', async () => {
  for (const path of ['enter', 'join', 'connect', 'sync', 'codes', 'progress']) {
    const request = new Request(`https://games.test/api/dispatch/${path}`, {
      method: 'POST',
      headers: { origin: 'https://games.test' },
      body: '{}',
    });
    const env = { ...testEnv, DISPATCH_SECRET: undefined };
    const response = await worker.fetch(request as never, env);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'not_found' });
  }
});

test('nothing that was signed is ever logged', async () => {
  const logs = (['log', 'warn', 'error', 'info'] as const).map((name) =>
    vi.spyOn(console, name).mockImplementation(() => {}),
  );
  const at = new Dashboard();
  await at.player('speedy42');
  await at.sync({ secret: 'another secret' });
  await new Browser().post('/api/dispatch/enter', { ticket: 'a.b' });
  await new Browser().post('/api/dispatch/join', { pass: 'a.b', username: 'speedy42' });
  for (const log of logs) expect(log).not.toHaveBeenCalled();
  vi.restoreAllMocks();
});

test('a DSP is made as Dispatch has it, and follows it', async () => {
  const at = new Dashboard();
  expect(await at.sync()).toEqual({ status: 200, state: 'linked' });
  const made = await dspOf(at.code);
  expect(made).toMatchObject({ name: 'Northline Logistics', station: 'DNX4', verified: 1 });
  // Sent twice it does no harm.
  await at.sync();
  Object.assign(at, { code: 'NEWCODE', name: 'North — “Line”', station: 'dkl2' });
  expect(await at.sync()).toMatchObject({ state: 'linked' });
  expect(await dspOf('NEWCODE')).toMatchObject({
    id: made!.id,
    name: 'North  Line',
    station: 'DKL2',
  });
  expect(await codes()).toEqual(['NEWCODE']);
});

test('what Dispatch said before is not taken after what it said since', async () => {
  const at = new Dashboard();
  const before = Date.now();
  later(1000);
  at.name = 'The new name';
  await at.sync();
  at.name = 'The old name';
  await at.sync({ at: before });
  expect(await dspOf(at.code)).toMatchObject({ name: 'The new name' });
  later(1000);
  await tell('sync', { dsp: { id: at.id }, gone: true });
  expect(await at.sync({ at: before })).toMatchObject({ state: 'off' });
  expect(await codes()).toEqual([]);
});

test('members taken in late are not taken over those said since', async () => {
  const at = new Dashboard();
  const { member, browser } = await at.player('speedy42');
  // What was said first has read who there was, and is about to take them off.
  const batch = DB.batch.bind(DB);
  let calls = 0;
  vi.spyOn(DB, 'batch').mockImplementation(async (statements) => {
    if (++calls === 2) {
      later(1000);
      at.members = [member];
      await at.sync();
    }
    return batch(statements);
  });
  at.members = [];
  expect(await at.sync()).toMatchObject({ status: 200, state: 'linked' });
  vi.restoreAllMocks();
  expect((await browser.get('/api/today')).status).toBe(200);
  expect(await at.enter(member)).toMatchObject({ me: { id: browser.id } });
});

test('a sync of five hundred members is taken, and the same again writes next to nothing', async () => {
  const at = new Dashboard();
  const { browser } = await at.player('speedy42');
  const others = Array.from({ length: 499 }, (_, i) => ({
    id: `many-${i}`,
    first: 'Christopher',
    last: 'L',
    owner: false,
    email: null,
  }));
  at.members.push(...others);
  const batches = vi.spyOn(DB, 'batch');
  const first = vi.spyOn(DB, 'prepare');
  expect(await at.sync()).toMatchObject({ status: 200, state: 'linked' });
  // Read and written, however many there are.
  expect(batches.mock.calls.length).toBe(2);
  const written = async () => {
    batches.mockClear();
    first.mockClear();
    await at.sync();
    const answers = await Promise.all(batches.mock.results.map(({ value }) => value));
    return (answers.flat() as D1Result[]).reduce((sum, { meta }) => sum + meta.rows_written, 0);
  };
  expect(await written()).toBe(1);
  expect(batches.mock.calls.length).toBe(1);
  at.members[3]!.first = 'Kit';
  expect(await written()).toBeLessThan(5);
  vi.restoreAllMocks();
  expect((await browser.get('/api/today')).status).toBe(200);
});

test('someone taken off Dispatch is signed out everywhere, and comes back as they were', async () => {
  const at = new Dashboard();
  const { member, browser } = await at.player('speedy42');
  const phone = new Browser();
  await at.enter(member, phone);
  const mate = await makePlayer((await dspOf(at.code))!.id);
  await earn(browser, 'wordy', 5, ['all']);
  const { arrival } = await at.enter(await at.member({ first: 'Late' }));
  const old = at.ticket(member);

  const { members } = at;
  at.members = [];
  await at.sync();
  for (const each of [browser, phone])
    expect(await each.get('/api/today')).toMatchObject({ status: 401, error: 'signed_out' });
  expect(await playerOf(browser.id)).toMatchObject({ role: 'player', removed_at: Date.now() });
  // Whoever joined by its link is its managers' to remove.
  expect((await mate.get('/api/today')).status).toBe(200);
  // Neither a ticket nor a pass from before works any more.
  expect(await phone.post('/api/dispatch/enter', { ticket: old })).toMatchObject({ status: 422 });
  const late = { pass: arrival!.pass, username: 'late' };
  expect(await new Browser().post('/api/dispatch/join', late)).toMatchObject({ status: 422 });
  // Nothing of who they were is kept.
  const { results } = await DB.prepare('SELECT * FROM dispatch_members').all();
  expect(results).toMatchObject([
    { member: member.id, here: 0, first: '', last: '', email: null, player: browser.id },
    { here: 0, first: '', player: null },
  ]);

  at.members = members;
  await at.sync();
  const back = await at.enter(member, browser);
  expect(back).toMatchObject({ me: { username: 'speedy42', first: 'Maria', removed: false } });
  const { rows } = await browser.get('/api/boards/dsp/wordy/all');
  expect(rows).toMatchObject([{ points: 5, me: true }]);
});

test('what is left of members and tickets that ended is forgotten in time', async () => {
  const at = new Dashboard();
  const { member } = await at.player('speedy42');
  at.members = [];
  await at.sync();
  const gone = new Dashboard();
  await gone.sync();
  await tell('sync', { dsp: { id: gone.id }, gone: true });
  await forgetOld(DB, Date.now() + 91 * 86_400_000);
  for (const table of ['dispatch_tickets', 'dispatch_members', 'players'])
    expect((await DB.prepare(`SELECT * FROM ${table}`).all()).results, table).toEqual([]);
  const { results } = await DB.prepare('SELECT id FROM dispatch_dsps').all();
  expect(results).toEqual([{ id: at.id }]);
  expect(member.id).toBeTruthy();
});

test('Games switched off leaves a DSP by itself, and on again links the same one', async () => {
  const at = new Dashboard();
  const { member, browser } = await at.player('speedy42', { owner: true });
  const { id } = (await dspOf(at.code))!;
  at.on = false;
  const { members } = at;
  at.members = [];
  expect(await at.sync()).toMatchObject({ status: 200, state: 'off' });
  const { me } = await browser.today();
  expect(me).toMatchObject({ role: 'owner', home: null, dsp: { linked: false, verified: true } });
  expect(await at.enter(member)).toMatchObject({ status: 409, error: 'dsp_waiting' });
  // It is theirs to look after now.
  await DB.prepare('UPDATE dsps SET verified=0 WHERE id=?').bind(id).run();
  const called = { code: 'OWNCODE', name: 'Our own', station: 'DNX4' };
  expect(await browser.post('/api/dsp', called)).toMatchObject({ status: 200 });

  Object.assign(at, { on: true, members });
  expect(await at.sync()).toMatchObject({ state: 'linked' });
  expect(await dspOf(at.code)).toMatchObject({ id, name: 'Northline Logistics' });
  expect((await browser.today()).me).toMatchObject({ role: 'owner', dsp: { linked: true } });
  expect(await at.enter(member)).toMatchObject({ me: { id: browser.id } });
});

test('who owns a DSP that was off is as Dispatch says once it is on again', async () => {
  const at = new Dashboard();
  const first = await at.player('speedy42', { owner: true });
  const second = await at.player('backroads', { owner: true, email: 'second@dsp.test' });
  const mate = await at.player('boxedin');
  const { members } = at;
  Object.assign(at, { on: false, members: [] });
  await at.sync();
  await DB.batch([
    DB.prepare("UPDATE players SET role='manager' WHERE id=?").bind(first.browser.id),
    DB.prepare("UPDATE players SET role='owner' WHERE id=?").bind(mate.browser.id),
  ]);
  Object.assign(second.member, { owner: false, email: null });
  Object.assign(at, { on: true, members });
  // Also where the first try gets no further than that it is on.
  const batch = DB.batch.bind(DB);
  let calls = 0;
  vi.spyOn(DB, 'batch').mockImplementation((statements) =>
    ++calls === 2 ? Promise.reject(new Error('Lost.')) : batch(statements),
  );
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  expect(await at.sync()).toMatchObject({ status: 500 });
  vi.restoreAllMocks();
  await at.sync();
  expect(await playerOf(first.browser.id)).toMatchObject({ role: 'owner' });
  expect(await playerOf(second.browser.id)).toMatchObject({ role: 'player', email: null });
  expect(await playerOf(mate.browser.id)).toMatchObject({ role: 'manager' });
});

test('a DSP deleted from Dispatch goes with everyone in it, unless it was unlinked', async () => {
  const [linked, off] = [new Dashboard(), new Dashboard()];
  const [gone, stays] = [await linked.player('speedy42'), await off.player('speedy42')];
  off.on = false;
  await off.sync();
  for (const { id } of [linked, off])
    for (let i = 0; i < 2; i++)
      expect(await tell('sync', { dsp: { id }, gone: true })).toEqual({
        status: 200,
        state: 'off',
      });
  expect(await codes()).toEqual([off.code]);
  expect((await gone.browser.get('/api/today')).status).toBe(401);
  expect((await stays.browser.get('/api/today')).status).toBe(200);
  const { results } = await DB.prepare('SELECT name, home FROM dispatch_dsps').all();
  expect(results).toEqual(Array(2).fill({ name: '', home: '' }));
});

test('the first owner to come owns the DSP, the next manages it, and neither for longer', async () => {
  const at = new Dashboard();
  const role = async ({ browser }: { browser: Browser }) => (await playerOf(browser.id))!.role;
  const player = await at.player('early_bird');
  const first = await at.player('speedy42', { owner: true, email: 'First@dsp.test' });
  const second = await at.player('boxedin', { owner: true, email: 'second@dsp.test' });
  expect(await Promise.all([player, first, second].map(role))).toEqual([
    'player',
    'owner',
    'manager',
  ]);
  expect(await playerOf(first.browser.id)).toMatchObject({ email: 'first@dsp.test' });

  Object.assign(first.member, { owner: false, email: null });
  await at.sync();
  expect(await playerOf(first.browser.id)).toMatchObject({ role: 'player', email: null });
  expect(await role(second)).toBe('owner');
  // One who is made an owner later manages it, and what its owner then says of them stands.
  player.member.owner = true;
  await at.sync();
  expect(await role(player)).toBe('manager');
  await second.browser.post(`/api/players/${player.browser.id}/role`, { role: 'player' });
  await at.sync();
  expect(await role(player)).toBe('player');
});

test('an address that has five DSPs already, or is no address, keeps no owner out', async () => {
  for (let i = 0; i < 5; i++) {
    const { id } = await makePlayer((await makeDsp()).id, { role: 'owner' });
    await DB.prepare("UPDATE players SET email='many@dsp.test' WHERE id=?").bind(id).run();
  }
  const at = new Dashboard();
  const many = await at.player('speedy42', { owner: true, email: 'many@dsp.test' });
  expect(await playerOf(many.browser.id)).toMatchObject({ role: 'owner', email: 'many@dsp.test' });
  const none = await at.player('boxedin', { owner: true, email: 'nowhere' });
  expect(await playerOf(none.browser.id)).toMatchObject({ role: 'manager', email: null });
  // Two with one address couldn't both set a password by it.
  const same = await at.player('backroads', { owner: true, email: 'many@dsp.test' });
  expect(await playerOf(same.browser.id)).toMatchObject({ role: 'manager', email: null });
  // Nor does one keep an address Dispatch no longer has for them.
  none.member.email = 'before@dsp.test';
  await at.sync();
  expect(await playerOf(none.browser.id)).toMatchObject({ email: 'before@dsp.test' });
  none.member.email = 'many@dsp.test';
  await at.sync();
  expect(await playerOf(none.browser.id)).toMatchObject({ email: null });
});

test.each([
  ['Zoë', 'É', 'Zoë', 'zoe_e'],
  ['Мария', 'Г', 'Мария', 'player'],
  ['Ann <b>1</b>', '', 'Ann bb', 'ann_bb'],
  ['🚚🚚', '?', '', 'player'],
  ['Bo', '', 'Bo', 'player'],
  ['Maximiliano-Alexandré', 'G', 'Maximiliano-Alexandré', 'maximilianoale_g'],
  ['x'.repeat(200), '', 'x'.repeat(40), 'xxxxxxxxxxxxxx'],
  ['Fuck', 'G', 'Fuck', 'player'],
])('%s %s is let in, shown as far as can be', async (first, last, shown, username) => {
  const at = new Dashboard();
  const member = await at.member({ first, last });
  const browser = new Browser();
  const { arrival } = await at.enter(member, browser);
  expect(arrival!.username).toBe(username === 'ann_bb' ? 'annbb' : username);
  const joined = await browser.post('/api/dispatch/join', {
    pass: arrival!.pass,
    username: arrival!.username,
  });
  expect(joined).toMatchObject({ status: 200, me: { first: shown } });
});

test('of two who arrive at once and pick one username, the other is told one that is free', async () => {
  const at = new Dashboard();
  const members = [await at.member(), await at.member()];
  const browsers = [new Browser(), new Browser()];
  const arrivals = await Promise.all(members.map((each, i) => at.enter(each, browsers[i])));
  expect(arrivals.map(({ arrival }) => arrival!.username)).toEqual(['maria_g', 'maria_g']);
  const answers = await Promise.all(
    arrivals.map(({ arrival }, i) =>
      browsers[i]!.post('/api/dispatch/join', { pass: arrival!.pass, username: 'maria_g' }),
    ),
  );
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 409]);
  const late = answers.findIndex(({ status }) => status === 409);
  expect(answers[late]).toMatchObject({ error: 'username_taken', free: 'maria_g2' });
  const { pass } = arrivals[late]!.arrival!;
  const again = await browsers[late]!.post('/api/dispatch/join', { pass, username: 'maria_g2' });
  expect(again.status).toBe(200);
  // The next one like them is offered one that is free.
  const { arrival } = await at.enter(await at.member());
  expect(arrival!.username).toBe('maria_g3');
});

test('a member new in two browsers at once becomes one player', async () => {
  const at = new Dashboard();
  const member = await at.member();
  const browsers = [new Browser(), new Browser()];
  const arrivals = await Promise.all(browsers.map((browser) => at.enter(member, browser)));
  const answers = await Promise.all(
    arrivals.map(({ arrival }, i) =>
      browsers[i]!.post('/api/dispatch/join', { pass: arrival!.pass, username: `maria_${i}` }),
    ),
  );
  expect(answers.map(({ status }) => status).sort()).toEqual([200, 422]);
  const late = answers.findIndex(({ status }) => status === 422);
  // Which asks for another ticket, and is let in as the player that was made.
  const { me } = await at.enter(member, browsers[late]);
  expect(me).toMatchObject({ username: `maria_${1 - late}` });
  expect((await DB.prepare('SELECT id FROM players').all()).results).toHaveLength(1);
});

test('a pass lasts an hour, and is spent though its player is gone since', async () => {
  const at = new Dashboard();
  const member = await at.member();
  const { arrival } = await at.enter(member);
  const { pass } = arrival!;
  const join = (username: string) => new Browser().post('/api/dispatch/join', { pass, username });
  later(60 * MINUTE + 1);
  expect(await join('speedy42')).toMatchObject({ status: 422, error: 'ticket_ended' });
  later(-MINUTE);
  expect((await join('speedy42')).status).toBe(200);
  await DB.prepare('DELETE FROM players').run();
  expect(await join('speedy42')).toMatchObject({ status: 422, error: 'ticket_ended' });
  expect(await at.enter(member)).toHaveProperty('arrival.username', 'maria_g');
});

/** A DSP claimed here before Dispatch says it has the same short code. */
async function claimed() {
  const at = new Dashboard();
  const { id } = await makeDsp();
  await DB.prepare('UPDATE dsps SET code=?, name=? WHERE id=?')
    .bind(at.code, 'Whoever Claimed', id)
    .run();
  return { at, id };
}

test('a DSP whose short code another has waits, and the platform owner links the two', async () => {
  const { at, id } = await claimed();
  const owner = await withPassword(id, { role: 'owner' });
  const maria = await at.member();
  expect(await at.sync()).toEqual({ status: 200, state: 'waiting' });
  expect(await at.enter(maria)).toMatchObject({ status: 409, error: 'dsp_waiting' });
  const browser = await platformOwner();
  const { code, name, station } = at;
  expect(await unlinked(browser)).toEqual([{ id: at.id, code, name, station, linked: false }]);
  const link = (sent: object) => browser.post(`/api/admin/dispatch/${at.id}`, sent);
  // Not what the platform owner read, once Dispatch has said otherwise.
  expect(await link({ link: true, seen: 'OTHER' })).toMatchObject({ status: 409 });
  expect(await new Browser().post(`/api/admin/dispatch/${at.id}`, {})).toMatchObject({
    status: 401,
  });
  expect(await link({ link: true, seen: code })).toEqual({ status: 200 });
  expect(await unlinked(browser)).toEqual([]);
  expect(await dspOf(code)).toMatchObject({ id, name, verified: 1 });
  expect(await at.sync()).toMatchObject({ state: 'linked' });

  // One who has an account there says so, by its password.
  const phone = new Browser();
  const { arrival } = await at.enter(maria, phone);
  expect(arrival).toMatchObject({ connects: true });
  const connect = (sent: object) =>
    phone.post('/api/dispatch/connect', { pass: arrival!.pass, ...sent });
  expect(await connect({ username: 'nobody', password: PASSWORD })).toMatchObject({
    error: 'no_player',
  });
  expect(await connect({ username: owner.username, password: 'not this' })).toMatchObject({
    error: 'wrong_password',
  });
  expect(await connect({ username: owner.username, password: PASSWORD })).toMatchObject({
    status: 200,
    me: { id: owner.id, first: 'Maria', role: 'owner', hasPassword: true },
  });
  expect(await at.enter(maria)).toMatchObject({ me: { id: owner.id } });
  // It is nobody else's then, and the first owner to come from Dispatch has the DSP.
  const devon = await at.member({ first: 'Devon', owner: true });
  const next = await at.enter(devon);
  expect(next.arrival).toMatchObject({ connects: false });
  const theirs = { username: owner.username, password: PASSWORD, pass: next.arrival!.pass };
  expect(await new Browser().post('/api/dispatch/connect', theirs)).toMatchObject({
    status: 409,
    error: 'not_yours',
  });
  await new Browser().post('/api/dispatch/join', { pass: theirs.pass, username: 'boxedin' });
  expect(await playerOf(owner.id)).toMatchObject({ role: 'manager' });
});

test('a password that was reset meanwhile makes no account anyone’s', async () => {
  const { at, id } = await claimed();
  const owner = await withPassword(id, { role: 'owner' });
  const maria = await at.member();
  const admin = await platformOwner();
  await admin.post(`/api/admin/dispatch/${at.id}`, { link: true, seen: at.code });
  const { arrival } = await at.enter(maria);
  const batch = DB.batch.bind(DB);
  vi.spyOn(DB, 'batch').mockImplementationOnce(async (statements) => {
    await DB.prepare("UPDATE players SET password='1.new' WHERE id=?").bind(owner.id).run();
    return batch(statements);
  });
  const said = { pass: arrival!.pass, username: owner.username, password: PASSWORD };
  expect(await new Browser().post('/api/dispatch/connect', said)).toMatchObject({ status: 409 });
  vi.restoreAllMocks();
  expect(await at.enter(maria)).toHaveProperty('arrival');
});

test('a DSP that is linked meanwhile is neither handed over nor given another short code', async () => {
  const { at, id } = await claimed();
  const owner = await makePlayer(id, { role: 'owner' });
  const mate = await makePlayer(id);
  await at.sync();
  const admin = await platformOwner();
  /** Does something as another links the two, just before it is written. */
  const late = async (doing: () => Promise<{ status: number }>) => {
    await DB.prepare('UPDATE dispatch_dsps SET dsp=NULL').run();
    const batch = DB.batch.bind(DB);
    let isDone = false;
    vi.spyOn(DB, 'batch').mockImplementation(async (statements) => {
      // What is read as they sign in comes first.
      if (!isDone && (statements as unknown as { statement: string }[]).some(writes)) {
        isDone = true;
        await DB.prepare('UPDATE dispatch_dsps SET dsp=?').bind(id).run();
      }
      return batch(statements);
    });
    const { status } = await doing();
    vi.restoreAllMocks();
    expect(isDone).toBe(true);
    return status;
  };
  const writes = ({ statement }: { statement: string }) =>
    /^\s*UPDATE (players|dsps)/.test(statement);
  expect(await late(() => owner.post(`/api/players/${mate.id}/owner`, {}))).toBe(409);
  expect(await playerOf(owner.id)).toMatchObject({ role: 'owner' });
  const anew = { link: false, seen: at.code };
  expect(await late(() => admin.post(`/api/admin/dispatch/${at.id}`, anew))).toBe(409);
  expect(await dspOf(at.code)).toMatchObject({ id });
});

test('a link that comes too late ends no other’s', async () => {
  const { at, id } = await claimed();
  const before = new Dashboard();
  const { member } = await before.player('speedy42');
  const old = (await dspOf(before.code))!.id;
  before.on = false;
  await before.sync();
  // The one that is off is found at the short code another now has there.
  await DB.batch([
    DB.prepare('DELETE FROM dsps WHERE id=?').bind(id),
    DB.prepare('UPDATE dsps SET code=? WHERE id=?').bind(at.code, old),
  ]);
  await at.sync();
  const admin = await platformOwner();
  const batch = DB.batch.bind(DB);
  vi.spyOn(DB, 'batch').mockImplementationOnce(async (statements) => {
    await DB.prepare('UPDATE dispatch_dsps SET is_on=0 WHERE id=?').bind(at.id).run();
    return batch(statements);
  });
  expect(
    await admin.post(`/api/admin/dispatch/${at.id}`, { link: true, seen: at.code }),
  ).toMatchObject({ status: 409 });
  vi.restoreAllMocks();
  const { results } = await DB.prepare(
    'SELECT member.member, told.dsp FROM dispatch_members member JOIN dispatch_dsps told ON told.id=member.dsp',
  ).all();
  expect(results).toEqual([{ member: member.id, dsp: old }]);
});

test('or makes a new one that takes the short code, and the other gets one like it', async () => {
  const { at, id } = await claimed();
  await at.sync();
  const browser = await platformOwner();
  await tell('codes', { codes: [at.code, `${at.code}2`] });
  const answer = await browser.post(`/api/admin/dispatch/${at.id}`, { link: false, seen: at.code });
  expect(answer).toEqual({ status: 200 });
  expect(await dspOf(`${at.code}3`)).toMatchObject({ id, name: 'Whoever Claimed', verified: 0 });
  expect(await dspOf(at.code)).toMatchObject({ name: at.name, verified: 1 });
  expect(await unlinked(browser)).toEqual([]);
  const log = await DB.prepare('SELECT action, subject FROM admin_log ORDER BY id DESC').first();
  expect(log).toEqual({ action: 'new', subject: at.code });
});

test('a linked DSP keeps its short code while its next is another’s, and gets it once it may', async () => {
  const { at: other, id } = await claimed();
  const at = new Dashboard();
  const { member } = await at.player('speedy42');
  const had = at.code;
  Object.assign(at, { code: other.code, name: 'New Name' });
  expect(await at.sync()).toMatchObject({ state: 'waiting' });
  expect(await dspOf(had)).toMatchObject({ name: 'New Name' });
  // They play on meanwhile.
  expect(await at.enter(member)).toMatchObject({ status: 200, me: { dsp: { code: had } } });
  const browser = await platformOwner();
  expect(await unlinked(browser)).toMatchObject([{ id: at.id, code: other.code, linked: true }]);
  // It is one DSP here already, and not two.
  const answer = (link: boolean) =>
    browser.post(`/api/admin/dispatch/${at.id}`, { link, seen: other.code });
  expect(await answer(true)).toMatchObject({ status: 409, error: 'changed' });
  expect((await answer(false)).status).toBe(200);
  expect(await dspOf(other.code)).toMatchObject({ name: 'New Name' });
  expect(await dspOf(`${other.code}2`)).toMatchObject({ id });
});

test('DSPs that trade short codes in the same minute have them, whoever is told first', async () => {
  const [one, two, three] = [new Dashboard(), new Dashboard(), new Dashboard()];
  for (const each of [one, two, three]) {
    await each.sync();
    each.name = `Was ${each.code}`;
  }
  const [a, b, c] = [one.code, two.code, three.code];
  [one.code, two.code, three.code] = [b, c, a];
  for (const each of [one, two, three]) await each.sync();
  for (const [code, name] of [
    [b, `Was ${a}`],
    [c, `Was ${b}`],
    [a, `Was ${c}`],
  ])
    expect(await dspOf(code!)).toMatchObject({ name });
  expect(await codes()).toHaveLength(3);

  // A new one that comes before the one that had its short code has left it.
  const next = new Dashboard();
  next.code = b;
  expect(await next.sync()).toMatchObject({ state: 'waiting' });
  expect(await unlinked(await platformOwner())).toEqual([]);
  one.code = 'ELSEWHERE';
  expect(await one.sync()).toMatchObject({ state: 'linked' });
  expect(await dspOf(b)).toMatchObject({ name: 'Northline Logistics' });
});

test('nobody can claim a short code that is a DSP’s on Dispatch', async () => {
  await tell('codes', { codes: ['NLLG', 'crvo'] });
  const { id } = await makeDsp();
  const owner = await makePlayer(id, { role: 'owner' });
  const called = { name: 'Crestview', station: 'DNX4' };
  const bad = { status: 422, error: 'bad_code' };
  for (const code of ['NLLG', 'crvo']) {
    expect(await owner.post('/api/claim/check', { ...called, code })).toEqual(bad);
    expect(await owner.post('/api/dsp', { ...called, code })).toEqual(bad);
    const browser = await platformOwner();
    expect(await browser.post(`/api/admin/dsps/${id}/code`, { code })).toEqual(bad);
  }
  // It is whole each time.
  await tell('codes', { codes: ['CRVO'] });
  expect((await owner.post('/api/dsp', { ...called, code: 'NLLG' })).status).toBe(200);
  // One that has it already may be called something else and keep it.
  await tell('codes', { codes: ['NLLG'] });
  const same = { name: 'Northline', station: 'DNX4', code: 'NLLG' };
  expect((await owner.post('/api/dsp', same)).status).toBe(200);
});

test('a linked DSP can’t be renamed, handed over or deleted here', async () => {
  const at = new Dashboard();
  const { browser: owner } = await at.player('speedy42', { owner: true });
  const { browser: mate } = await at.player('boxedin');
  const called = { name: 'Mine', code: 'MINE', station: 'DNX4' };
  const refused = { status: 403, error: 'forbidden' };
  expect(await owner.post('/api/dsp', called)).toEqual(refused);
  expect(await owner.post(`/api/players/${mate.id}/owner`, {})).toEqual(refused);
  expect(await owner.post('/api/dsp/delete', {})).toEqual(refused);
  const { id } = (await dspOf(at.code))!;
  const browser = await platformOwner();
  expect(await browser.post(`/api/admin/dsps/${id}/code`, { code: 'MINE' })).toMatchObject({
    status: 409,
  });
  expect(await codes()).toEqual([at.code]);
  // Its managers are still its owner's to choose, and its invite works.
  expect((await owner.post(`/api/players/${mate.id}/role`, { role: 'manager' })).status).toBe(200);
  const { invite } = await owner.get('/api/players');
  const joining = { invite, username: 'joined', password: PASSWORD };
  const joined = await new Browser().post('/api/join', joining);
  expect(joined).toMatchObject({ status: 200, me: { home: null, dsp: { linked: true } } });
});

test('one with no password can’t sign in with any, and sets one without', async () => {
  const at = new Dashboard();
  const { browser, member } = await at.player('speedy42');
  const { password } = (await playerOf(browser.id))!;
  const signIn = (typed: string) =>
    new Browser().post('/api/sign-in', { code: at.code, username: 'speedy42', password: typed });
  const wrong = { status: 422, error: 'wrong_password' };
  for (const typed of ['', PASSWORD, password, '.', 'undefined'])
    expect(await signIn(typed)).toEqual(wrong);
  const phone = new Browser();
  await at.enter(member, phone);

  expect(await browser.post('/api/me/password', { next: 'short' })).toMatchObject({
    error: 'invalid_next',
  });
  expect(await browser.post('/api/me/password', { next: PASSWORD })).toEqual({ status: 200 });
  expect((await browser.today()).me).toMatchObject({ hasPassword: true });
  // Which signs out the others, as any new one does.
  expect((await phone.get('/api/today')).status).toBe(401);
  expect(await signIn(PASSWORD)).toMatchObject({ status: 200, me: { username: 'speedy42' } });
  // From then on it is asked for.
  expect(await browser.post('/api/me/password', { next: 'another24' })).toEqual(wrong);
});

test('a manager’s reset link gives one a password too', async () => {
  const at = new Dashboard();
  const { browser: owner } = await at.player('speedy42', { owner: true });
  const { browser } = await at.player('boxedin');
  const { token } = await owner.post(`/api/players/${browser.id}/reset`);
  // Called something else on Dispatch meanwhile, the link still works.
  at.members[1]!.first = 'Mary';
  await at.sync();
  const reset = await new Browser().post(`/api/resets/${String(token)}`, { password: PASSWORD });
  expect(reset).toMatchObject({ status: 200, me: { username: 'boxedin', hasPassword: true } });
});

test('one who moved to another DSP is left there, and is new again at the one they left', async () => {
  const [at, other] = [new Dashboard(), await makeDsp()];
  const { browser, member } = await at.player('speedy42');
  const moving = { code: other.code, invite: other.invite };
  expect((await browser.post('/api/move', moving)).status).toBe(200);
  expect((await browser.today()).me).toMatchObject({ home: null, dsp: { linked: false } });
  at.members = [];
  await at.sync();
  expect((await browser.get('/api/today')).status).toBe(200);
  at.members = [member];
  later(1000);
  await at.sync();
  const back = new Browser();
  const { arrival } = await at.enter(member, back);
  const { pass } = arrival!;
  expect(await back.post('/api/dispatch/join', { pass, username: 'speedy42' })).toMatchObject({
    status: 200,
  });
  expect((await browser.today()).me.dsp).toMatchObject({ code: other.code });
});

test('a DSP that has no station yet isn’t shown everyone as its own', async () => {
  const at = new Dashboard();
  at.station = '';
  const { browser } = await at.player('speedy42');
  await earn(await makePlayer((await makeDsp({ verified: true })).id), 'wordy', 5, ['all']);
  await earn(browser, 'wordy', 3, ['all']);
  later(6 * MINUTE);
  const { rows } = await browser.get('/api/boards/station/wordy/all');
  expect(rows).toMatchObject([{ points: 3, rank: 1, me: true }]);
});

test('Dispatch’s own page is told how far a member is, and where their DSP stands', async () => {
  const at = new Dashboard();
  const { browser, member } = await at.player('speedy42');
  const ask = (who: string, dsp = at.id) => tell('progress', { dsp, member: who });
  type Shown = { id: string; name: string; color: string; cover: string; progress: number };
  const games = async (who: string) => (await ask(who)).games as Shown[];
  const { games: day } = await browser.today();
  const today = async () => (await browser.today()).games.wordy!.progress;
  await browser.move('wordy', 'guess', day.wordy!, 0, { word: 'moist' });
  const shown = await games(member.id);
  expect(shown.map(({ id }) => id)).toEqual(Object.keys(day));
  expect(shown[0]).toMatchObject({ id: 'wordy', name: 'Wordy', color: '#111827' });
  expect(shown[0]!.progress).toBe(await today());
  expect(shown[0]!.progress).toBeGreaterThan(0);
  for (const { cover } of shown) expect(cover).toMatch(/^data:image\/svg\+xml,%3Csvg/);
  expect((await games('nobody')).every(({ progress }) => progress === 0)).toBe(true);
  expect(await ask(member.id)).toMatchObject({ status: 200, rank: null, of: 0 });

  const { id } = (await dspOf(at.code))!;
  for (let i = 0; i < 5; i++) await earn(await makePlayer(id), 'overall', 50, ['2030-01-10']);
  await DB.prepare("INSERT INTO hidden (game) VALUES ('huey')").run();
  later(2 * MINUTE);
  expect(await ask(member.id)).toMatchObject({ rank: 1, of: 1 });
  expect((await games(member.id)).map(({ id }) => id)).not.toContain('huey');
  // The board of DSPs is made once a minute, however many ask.
  const made = vi.spyOn(DB, 'prepare');
  await ask(member.id);
  expect(made.mock.calls.filter(([sql]) => sql.includes('INSERT INTO boards'))).toEqual([]);
  vi.restoreAllMocks();
  // What one who has moved on plays is their new DSP's to see.
  const other = await makeDsp();
  await DB.prepare('UPDATE players SET dsp=? WHERE id=?').bind(other.id, browser.id).run();
  expect((await games(member.id)).every(({ progress }) => progress === 0)).toBe(true);
  await DB.prepare('UPDATE players SET dsp=? WHERE id=?').bind(id, browser.id).run();
  await DB.prepare('DELETE FROM hidden').run();
  expect(await ask(member.id, 'unknown')).toEqual({ status: 404, error: 'no_dsp' });
  at.on = false;
  await at.sync();
  expect(await ask(member.id)).toEqual({ status: 404, error: 'no_dsp' });
});

test('what someone had in Dispatch’s own games is theirs once they come, and only once', async () => {
  const at = new Dashboard();
  const [maria, devon, late] = [await at.member(), await at.member(), await at.member()];
  const record = { game: 'wordy', played: 3, streak: 2, best_streak: 3, finished: '2030-01-09' };
  const score = (period: string, game: string, points: number) => ({
    ...{ period, game, points },
    share: 50,
  });
  const data = {
    records: [{ ...record, totals: { solved: 3 }, perfect: 1 }],
    scores: [
      score('2030-01-09', 'wordy', 4),
      score('all', 'wordy', 12),
      score('all', 'overall', 50),
    ],
  };
  await DB.batch(
    [maria, devon, late].map(({ id }) =>
      DB.prepare('INSERT INTO moves (dsp, member, data) VALUES (?, ?, ?)').bind(
        at.id,
        id,
        JSON.stringify(data),
      ),
    ),
  );
  const left = async () =>
    (await DB.prepare('SELECT member FROM moves').all()).results.map(({ member }) => member);

  const browser = new Browser();
  const { arrival } = await at.enter(maria, browser);
  expect(await left()).toHaveLength(3);
  const joined = { pass: arrival!.pass, username: 'speedy42' };
  const { me } = (await browser.post('/api/dispatch/join', joined)) as { me?: Player };
  const { games } = await browser.today();
  const { played, streak, bestStreak, points } = games.wordy!.record;
  expect({ played, streak, bestStreak, points }).toEqual({
    played: 3,
    streak: 2,
    bestStreak: 3,
    points: 12,
  });
  const { rows } = await browser.get('/api/boards/dsp/overall/all');
  expect(rows).toMatchObject([{ points: 50, me: true }]);
  expect(await left()).toEqual([devon.id, late.id].sort());

  // One who says an account is theirs keeps what they had there, too.
  const { id } = (await dspOf(at.code))!;
  const known = await withPassword(id);
  await DB.batch([
    DB.prepare("INSERT INTO records (player, game, played) VALUES (?, 'wordy', 1)").bind(known.id),
    DB.prepare(
      "INSERT INTO scores (player, period, game, points, share) VALUES (?, 'all', 'wordy', 5, 20)",
    ).bind(known.id),
  ]);
  const phone = new Browser();
  const next = await at.enter(devon, phone);
  const said = { pass: next.arrival!.pass, username: known.username, password: PASSWORD };
  expect(await phone.post('/api/dispatch/connect', said)).toMatchObject({ status: 200 });
  expect((await phone.today()).games.wordy!.record).toMatchObject({
    played: 3,
    streak: 2,
    points: 17,
  });
  expect(me!.id).not.toBe(known.id);

  // Nothing is left of a DSP that is gone from Dispatch, also one that never had the site.
  expect(await left()).toEqual([late.id]);
  await DB.prepare("INSERT INTO moves (dsp, member, data) VALUES ('never', 'kit', '{}')").run();
  await tell('sync', { dsp: { id: 'never' }, gone: true });
  await tell('sync', { dsp: { id: at.id }, gone: true });
  expect(await left()).toEqual([]);
});

test('a member removed here by a manager stays so, whatever Dispatch says again', async () => {
  const at = new Dashboard();
  const { browser: owner } = await at.player('speedy42', { owner: true });
  const { browser, member } = await at.player('boxedin');
  await owner.post(`/api/players/${browser.id}/remove`);
  await at.sync();
  const mates = (await owner.get('/api/players')).players as Mate[];
  expect(mates.map(({ username }) => username)).toEqual(['speedy42']);
  const phone = new Browser();
  expect(await at.enter(member, phone)).toEqual({ status: 200 });
  expect(await phone.get('/api/today')).toMatchObject({ status: 403, error: 'removed' });
});
