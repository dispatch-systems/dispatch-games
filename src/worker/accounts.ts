import type { Sent } from '../games/daily.ts';
import { provenBy, spend } from './emails.ts';
import { Fault } from './fault.ts';
import * as names from './names.ts';
import { lock, unlocks } from './passwords.ts';
import type { Known, Player } from './session.ts';
import { digest, short } from './tokens.ts';

const MINUTE = 60_000;
/** Wrong passwords in a row before the next has to wait, and how long. */
const TRIES = 10;
const WAIT = 15 * MINUTE;
/** The most DSPs one address may claim. */
const CLAIMS = 5;

/** What the site shows of who is signed in. */
export interface Me {
  id: number;
  username: string;
  first: string;
  last: string;
  role: Player['role'];
  removed: boolean;
  dsp: { code: string; name: string; station: string; verified: boolean };
}

export async function me(db: D1Database, id: number): Promise<Me> {
  const row = await db
    .prepare(
      `SELECT player.username, player.first_name AS first, player.last_name AS last, player.role,
         player.removed_at, dsps.code, dsps.name, dsps.station, dsps.verified
       FROM players player JOIN dsps ON dsps.id=player.dsp WHERE player.id=?`,
    )
    .bind(id)
    .first<
      Pick<Me, 'username' | 'first' | 'last' | 'role'> &
        Omit<Me['dsp'], 'verified'> & { verified: number; removed_at: number | null }
    >();
  const { removed_at, code, name, station, verified, ...rest } = row!;
  const dsp = { code, name, station, verified: !!verified };
  return { id, ...rest, removed: removed_at !== null, dsp };
}

/** Whether a write failed because someone else has the name. */
const isTaken = (failure: unknown) =>
  failure instanceof Error && failure.message.includes('UNIQUE constraint failed');

/** A username like `name` that nobody at the DSP has. */
async function free(db: D1Database, dsp: number, name: string) {
  const base = name.replace(/\d+$/, '').slice(0, 13);
  const { results } = await db
    .prepare("SELECT username FROM players WHERE dsp=? AND username LIKE ? ESCAPE '\\'")
    .bind(dsp, `${base.replaceAll('_', '\\_')}%`)
    .all<{ username: string }>();
  const had = new Set(results.map(({ username }) => username.toLowerCase()));
  let next = Number(/\d+$/.exec(name)?.[0] ?? 1) + 1;
  while (had.has(`${base}${next}`.toLowerCase())) next++;
  return `${base}${next}`;
}

/** Writes a username, or says which one is free. */
export async function named<T>(
  db: D1Database,
  dsp: number,
  username: string,
  write: () => Promise<T>,
) {
  try {
    return await write();
  } catch (failure) {
    if (!isTaken(failure)) throw failure;
    throw new Fault('username_taken', 409, { free: await free(db, dsp, username) });
  }
}

/** Asks for a look at a username that may be a bad one. */
export async function doubt(db: D1Database, player: number, username: string, now: number) {
  if (!names.isDoubtful(username)) return;
  await db
    .prepare(
      `INSERT INTO reports (kind, dsp, player, created_at)
       SELECT 'username', dsp, id, ?2 FROM players WHERE id=?1 ON CONFLICT DO NOTHING`,
    )
    .bind(player, now)
    .run();
}

export const dspByCode = async (db: D1Database, code: unknown) => {
  const row = await db
    .prepare('SELECT id, code, name, station, invite FROM dsps WHERE code=?')
    .bind(String(code).toUpperCase())
    .first<{ id: number; code: string; name: string; station: string; invite: string }>();
  if (!row) throw new Fault('no_dsp', 404);
  return row;
};

/** The DSP whose invite link this is. */
export async function invitedTo(db: D1Database, code: unknown, invite: unknown) {
  const dsp = await dspByCode(db, code);
  if (dsp.invite !== invite) throw new Fault('no_invite', 404);
  return dsp;
}

/** The player whose username and password these are. */
export async function whose(db: D1Database, sent: Sent, now: number): Promise<Known> {
  const dsp = await dspByCode(db, sent.code);
  // Counted before it is looked at, so guesses sent at once count too.
  const row = await db
    .prepare(
      `UPDATE players SET tries=iif(tried_at>?3, tries+1, 1), tried_at=?4
       WHERE dsp=?1 AND username=?2 AND NOT (tries>=${TRIES} AND tried_at>?3)
       RETURNING id, password`,
    )
    .bind(dsp.id, String(sent.username).trim(), now - WAIT, now)
    .first<Known>();
  if (!row) {
    const known = await db
      .prepare('SELECT 1 FROM players WHERE dsp=? AND username=?')
      .bind(dsp.id, String(sent.username).trim())
      .first();
    throw known ? new Fault('too_many_tries', 429) : new Fault('no_player', 404);
  }
  if (!(await unlocks(String(sent.password), row.password))) throw new Fault('wrong_password', 422);
  await db.prepare('UPDATE players SET tries=0 WHERE id=?').bind(row.id).run();
  return row;
}

/** Checks a signed-in player's own password, for what can't be undone. */
export async function sure(db: D1Database, { id }: Player, sent: Sent): Promise<Known> {
  const row = await db
    .prepare('SELECT id, password FROM players WHERE id=?')
    .bind(id)
    .first<Known>();
  if (!(await unlocks(String(sent.password), row!.password)))
    throw new Fault('wrong_password', 422);
  return row!;
}

const person = async (sent: Sent) => ({
  username: names.username(sent),
  first: names.personName(sent, 'first'),
  last: names.personName(sent, 'last'),
  password: await lock(names.password(sent)),
});

/** Makes a player at the DSP whose invite they have. */
export async function join(db: D1Database, sent: Sent, now: number): Promise<Known> {
  const dsp = await invitedTo(db, sent.code, sent.invite);
  const { username, first, last, password } = await person(sent);
  const { id } = await named(db, dsp.id, username, async () => {
    const row = await db
      .prepare(
        `INSERT INTO players (dsp, username, password, first_name, last_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?) RETURNING id`,
      )
      .bind(dsp.id, username, password, first, last, now)
      .first<{ id: number }>();
    return row!;
  });
  await doubt(db, id, username, now);
  return { id, password };
}

/** Makes a DSP, and its owner of whoever proved an address. */
export async function claim(db: D1Database, sent: Sent, now: number): Promise<Known> {
  const address = await provenBy(db, sent.pass, now);
  const dsp = { code: names.code(sent), name: names.dspName(sent), station: names.station(sent) };
  const { username, first, last, password } = await person(sent);
  const pass = await digest(String(sent.pass));
  const invite = short(6);
  const made = await db
    .batch<{ id: number }>([
      // The pass is spent here, and only by an address with claims left.
      db
        .prepare(
          `INSERT INTO dsps (code, name, station, invite, created_at)
           SELECT ?, ?, ?, ?, ? FROM passes
           WHERE token=? AND (SELECT count(*) FROM players WHERE players.email=passes.email)<${CLAIMS}`,
        )
        .bind(dsp.code, dsp.name, dsp.station, invite, now, pass),
      db
        .prepare(
          `INSERT INTO players (dsp, username, password, first_name, last_name, role, email, created_at)
           SELECT id, ?, ?, ?, ?, 'owner', ?, ? FROM dsps WHERE invite=? RETURNING id`,
        )
        .bind(username, password, first, last, address, now, invite),
      db.prepare('DELETE FROM passes WHERE token=? AND changes()=1').bind(pass),
    ])
    .catch((failure: unknown) => {
      throw isTaken(failure) ? new Fault('code_taken', 409) : failure;
    });
  const owner = made[1]!.results[0];
  if (!owner) {
    await provenBy(db, sent.pass, now);
    throw new Fault('too_many_claims', 422);
  }
  await doubt(db, owner.id, username, now);
  return { id: owner.id, password };
}

/** Tells the platform owner that whoever proved an address says a DSP is theirs. */
export async function dispute(db: D1Database, sent: Sent, now: number) {
  const address = await provenBy(db, sent.pass, now);
  const { id } = await dspByCode(db, sent.code);
  await db
    .prepare(
      `INSERT INTO reports (kind, dsp, detail, created_at) VALUES ('dsp', ?, ?, ?)
       ON CONFLICT DO NOTHING`,
    )
    .bind(id, address, now)
    .run();
}

/** The DSPs whoever has an address claimed, by their codes and the usernames they have there. */
export async function claimedBy(db: D1Database, address: string) {
  const { results } = await db
    .prepare(
      `SELECT dsps.code, dsps.name, player.username FROM players player
       JOIN dsps ON dsps.id=player.dsp WHERE player.email=? ORDER BY dsps.code`,
    )
    .bind(address)
    .all<{ code: string; name: string; username: string }>();
  return results;
}

/** A player as they were when they were let set a new password. */
type Account = Known & Pick<Player, 'dsp' | 'role'>;

/** Gives a player a new password, if they are still who was let set one. It signs them out
 * everywhere, and ends any link to set another. */
async function renew(db: D1Database, was: Account, password: string): Promise<Known> {
  const [renewed] = await db.batch([
    db
      .prepare(
        'UPDATE players SET password=?, tries=0 WHERE id=? AND password=? AND dsp=? AND role=?',
      )
      .bind(password, was.id, was.password, was.dsp, was.role),
    db.prepare('DELETE FROM sessions WHERE player=? AND changes()=1').bind(was.id),
    db.prepare('DELETE FROM resets WHERE player=?').bind(was.id),
  ]);
  if (!renewed!.meta.changes) throw new Fault('changed', 409);
  return { id: was.id, password };
}

/** Sets the password of whoever claimed a DSP, by the address they claimed it with. */
export async function resetByEmail(db: D1Database, sent: Sent, now: number) {
  const address = await provenBy(db, sent.pass, now);
  const { id } = await dspByCode(db, sent.code);
  const row = await db
    .prepare('SELECT id, dsp, role, password FROM players WHERE dsp=? AND email=?')
    .bind(id, address)
    .first<Account>();
  if (!row) throw new Fault('no_player', 404);
  const password = await lock(names.password(sent));
  await spend(db, sent.pass);
  return renew(db, row, password);
}

/** Whose password a reset link sets. */
export async function resetting(db: D1Database, token: string, now: number) {
  const row = await db
    .prepare(
      `SELECT player.id, player.dsp, player.role, player.password, player.username, dsps.code, dsps.name
       FROM resets reset
       JOIN players player ON player.id=reset.player AND player.dsp=reset.dsp AND player.role=reset.role
       JOIN dsps ON dsps.id=player.dsp
       WHERE reset.token=? AND reset.expires_at>?`,
    )
    .bind(await digest(token), now)
    .first<Account & { username: string; code: string; name: string }>();
  if (!row) throw new Fault('no_reset', 404);
  return row;
}

export async function resetByLink(db: D1Database, token: string, sent: Sent, now: number) {
  const account = await resetting(db, token, now);
  return renew(db, account, await lock(names.password(sent)));
}

/** Changes a player's own password, for one who knows the old. */
export async function changePassword(db: D1Database, player: Player, sent: Sent) {
  const known = await sure(db, player, sent);
  return renew(db, { ...player, ...known }, await lock(names.password(sent, 'next')));
}

/** Changes what a player is called. */
export async function rename(db: D1Database, { id, dsp }: Player, sent: Sent, now: number) {
  const username = names.username(sent);
  const [first, last] = [names.personName(sent, 'first'), names.personName(sent, 'last')];
  await named(db, dsp, username, () =>
    db
      .prepare('UPDATE players SET username=?, first_name=?, last_name=? WHERE id=?')
      .bind(username, first, last, id)
      .run(),
  );
  await doubt(db, id, username, now);
}

/** Moves a player to the DSP whose invite they have, which may be the one they were removed from:
 * an invite lets anyone in. Their scores go along, and what they earned for the DSP they leave
 * stays in its total. */
export async function move(db: D1Database, player: Player, sent: Sent) {
  const dsp = await invitedTo(db, sent.code, sent.invite);
  if (dsp.id === player.dsp && !player.removed) return;
  const username = sent.username === undefined ? player.username : names.username(sent);
  const [moved] = await named(db, dsp.id, username, () =>
    db.batch([
      db
        .prepare(
          `UPDATE players SET dsp=?, username=?, role='player', email=NULL, removed_at=NULL
           WHERE id=? AND dsp=? AND role<>'owner'`,
        )
        .bind(dsp.id, username, player.id, player.dsp),
      db
        .prepare(
          `INSERT INTO moved (dsp, period, game, player, points, share)
           SELECT ?2, period, game, player, scores.points - before.points,
             scores.share - before.share
           FROM scores JOIN (
             SELECT period, game, sum(points) AS points, sum(share) AS share FROM (
               SELECT period, game, points, share FROM moved WHERE player=?1
               UNION ALL SELECT period, game, 0, 0 FROM scores WHERE player=?1
             ) GROUP BY period, game
           ) before USING (period, game)
           WHERE player=?1 AND scores.points>before.points AND changes()=1
           ON CONFLICT DO UPDATE SET points=points+excluded.points, share=share+excluded.share`,
        )
        .bind(player.id, player.dsp),
    ]),
  );
  if (!moved!.meta.changes) throw new Fault('owner', 409);
}

/** Deletes a player and everything of theirs. */
export async function leave(db: D1Database, player: Player, sent: Sent) {
  if (player.role === 'owner') throw new Fault('owner', 409);
  await sure(db, player, sent);
  const { meta } = await db
    .prepare("DELETE FROM players WHERE id=? AND role<>'owner'")
    .bind(player.id)
    .run();
  if (!meta.changes) throw new Fault('owner', 409);
}
