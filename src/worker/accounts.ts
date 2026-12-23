import type { Dsp, Player } from '../api.ts';
import type { Sent } from '../games/daily.ts';
import { ANYTIME } from '../games/servers.ts';
import { provenBy, spend } from './emails.ts';
import { Fault } from './fault.ts';
import * as names from './names.ts';
import { isNone, lock, unlocks } from './passwords.ts';
import type { Known } from './session.ts';
import { digest, short } from './tokens.ts';

const MINUTE = 60_000;
/** Wrong passwords in a row before the next has to wait, and how long. */
const TRIES = 10;
const WAIT = 15 * MINUTE;
/** The most DSPs one address may claim. */
const CLAIMS = 5;
/** The most players a DSP has, and with those removed from it lately. Whatever shows a DSP reads all
 * of them, and its invite lets anyone in. */
const PLAYERS = 500;
const EVER = 1000;
/** How long the end of an invite link is. Whoever guesses one is let in, whichever DSP's it is. */
export const INVITE = 8;

/** Whether a write failed because someone else has the name. */
const isTaken = (failure: unknown) =>
  failure instanceof Error && failure.message.includes('UNIQUE constraint failed');

/** Writes a DSP, unless another has its short code. */
export const coded = <T>(write: Promise<T>) =>
  write.catch((failure: unknown) => {
    throw isTaken(failure) ? new Fault('code_taken', 409) : failure;
  });

/** `name`, or a username like it that nobody at the DSP has: counted on from the number it ends in,
 * and no longer than one may be. */
export async function free(db: D1Database, dsp: number, name: string) {
  const [, base = '', number = ''] = /^(.*?)(\d{0,4})$/.exec(name) ?? [];
  const counted = (count: number) => {
    const end = String(count).padStart(number.length, '0');
    return base.slice(0, 16 - end.length) + end;
  };
  const { results } = await db
    .prepare("SELECT username FROM players WHERE dsp=? AND username LIKE ? ESCAPE '\\'")
    .bind(dsp, `${base.slice(0, 11).replaceAll('_', '\\_')}%`)
    .all<{ username: string }>();
  const had = new Set(results.map(({ username }) => username.toLowerCase()));
  if (!had.has(name.toLowerCase())) return name;
  let next = Number(number || 1) + 1;
  while (had.has(counted(next).toLowerCase())) next++;
  return counted(next);
}

const taken = async (db: D1Database, dsp: number, username: string) =>
  new Fault('username_taken', 409, { free: await free(db, dsp, username) });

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
    throw await taken(db, dsp, username);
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

/** A short code as someone wrote it, as it is kept. */
const coding = (code: unknown) => String(code).trim().toUpperCase();
export const dspByCode = async (db: D1Database, code: unknown) => {
  const row = await db
    .prepare('SELECT id, code, name, station FROM dsps WHERE code=?')
    .bind(coding(code))
    .first<Dsp & { id: number }>();
  if (!row) throw new Fault('no_dsp', 404);
  return row;
};

/** The DSP whose invite link this is. The short code in the link may be one it had before. */
export async function invitedTo(db: D1Database, invite: unknown) {
  const row = await db
    .prepare('SELECT id, code, name, station, invite FROM dsps WHERE invite=?')
    .bind(String(invite).toLowerCase())
    .first<Dsp & { id: number; invite: string }>();
  if (!row) throw new Fault('no_invite', 404);
  return row;
}

/** Tries a password on the one player `which` finds. After too many wrong ones it finds nobody. The
 * wrong ones are forgotten by whoever takes the right one. */
async function tried(
  db: D1Database,
  which: string,
  who: unknown[],
  { password }: Sent,
  now: number,
): Promise<Known | undefined> {
  // Counted before it is looked at, so guesses sent at once count too.
  const row = await db
    .prepare(
      `UPDATE players SET tries=iif(tried_at>?1, tries+1, 1), tried_at=?2
       WHERE ${which} AND NOT (tries>=${TRIES} AND tried_at>?1) RETURNING id, password`,
    )
    .bind(now - WAIT, now, ...who)
    .first<Known>();
  if (!row) return undefined;
  if (!(await unlocks(String(password), row.password))) throw new Fault('wrong_password', 422);
  return row;
}

/** The player whose username and password these are. */
export async function whose(db: D1Database, sent: Sent, now: number): Promise<Known> {
  const username = String(sent.username).trim();
  const which = 'dsp=(SELECT id FROM dsps WHERE code=?3) AND username=?4';
  const player = await tried(db, which, [coding(sent.code), username], sent, now);
  if (player) return player;
  const { id } = await dspByCode(db, sent.code);
  const known = await db
    .prepare('SELECT 1 FROM players WHERE dsp=? AND username=?')
    .bind(id, username)
    .first();
  throw known ? new Fault('too_many_tries', 429) : new Fault('no_player', 404);
}

/** Checks a signed-in player's own password, for what can't be undone. One who has none is asked
 * nothing. */
export async function sure(db: D1Database, { id, hasPassword }: Player, sent: Sent, now: number) {
  if (!hasPassword) {
    const known = await db
      .prepare('SELECT id, password FROM players WHERE id=?')
      .bind(id)
      .first<Known>();
    if (known && isNone(known.password)) return known;
  }
  const player = await tried(db, 'id=?3', [id], sent, now);
  if (!player) throw new Fault('too_many_tries', 429);
  await db.prepare('UPDATE players SET tries=0 WHERE id=?').bind(id).run();
  return player;
}

const person = (sent: Sent) => ({
  username: names.username(sent),
  first: names.personName(sent, 'first'),
  last: names.personName(sent, 'last'),
  password: names.password(sent),
});

/** Refuses whoever a DSP has no room for, and a username another there has. */
export async function admit(db: D1Database, dsp: number, username: string, player = 0) {
  const row = await db
    .prepare(
      `SELECT count(*) AS ever, count(*) - count(removed_at) AS here,
         max(username=?2) AS taken
       FROM players WHERE dsp=?1 AND id<>?3`,
    )
    .bind(dsp, username, player)
    .first<{ ever: number; here: number; taken: 0 | 1 | null }>();
  if (row!.here >= PLAYERS || row!.ever >= EVER) throw new Fault('dsp_full', 409);
  if (row!.taken) throw await taken(db, dsp, username);
}

/** Whether a DSP has room beside a player, as someone is written into it: many may have been let in at
 * once. */
export const roomAt = (dsp: string, player = '0') => `(
  SELECT count(*) - count(removed_at)<${PLAYERS} AND count(*)<${EVER}
  FROM players WHERE dsp=${dsp} AND id<>${player}
)`;
/** Whether the DSP ?1 has room for the player ?3, and still the invite ?2: it may have been replaced,
 * or the DSP deleted. */
const LETS_IN = `EXISTS (SELECT 1 FROM dsps WHERE id=?1 AND invite=?2) AND ${roomAt('?1', '?3')}`;

/** Makes a player at the DSP whose invite they have. */
export async function join(db: D1Database, sent: Sent, now: number): Promise<Known> {
  const dsp = await invitedTo(db, sent.invite);
  const { username, first, last, password: said } = person(sent);
  await admit(db, dsp.id, username);
  const password = await lock(said);
  const made = await named(db, dsp.id, username, () =>
    db
      .prepare(
        `INSERT INTO players (dsp, username, password, first_name, last_name, created_at)
         SELECT ?1, ?4, ?5, ?6, ?7, ?8 WHERE ${LETS_IN} RETURNING id`,
      )
      .bind(dsp.id, dsp.invite, 0, username, password, first, last, now)
      .first<{ id: number }>(),
  );
  if (!made) {
    await invitedTo(db, sent.invite);
    throw new Fault('dsp_full', 409);
  }
  await doubt(db, made.id, username, now);
  return { id: made.id, password };
}

const dspSaid = (sent: Sent) => ({
  code: names.code(sent),
  name: names.dspName(sent),
  station: names.station(sent),
});

/** Refuses a short code that is a DSP's on Dispatch, or another's than `dsp` here. */
export async function checkShortCode(db: D1Database, code: string, dsp = 0) {
  const row = await db
    .prepare(
      `SELECT EXISTS (SELECT 1 FROM dispatch_codes WHERE code=?1) AS kept,
         EXISTS (SELECT 1 FROM dsps WHERE code=?1 AND id<>?2) AS taken`,
    )
    .bind(code, dsp)
    .first<{ kept: 0 | 1; taken: 0 | 1 }>();
  if (row!.kept) throw new Fault('bad_code', 422);
  if (row!.taken) throw new Fault('code_taken', 409);
}

/** Refuses what a DSP can't be called, before its owner has gone on to the rest. */
export const checkDsp = (db: D1Database, sent: Sent) => checkShortCode(db, dspSaid(sent).code);

/** Makes a DSP, and its owner of whoever proved an address. */
export async function claim(db: D1Database, sent: Sent, now: number): Promise<Known> {
  const address = await provenBy(db, sent.pass, now);
  const dsp = dspSaid(sent);
  const { username, first, last, password: said } = person(sent);
  await checkShortCode(db, dsp.code);
  const password = await lock(said);
  const pass = await digest(String(sent.pass));
  const invite = short(INVITE);
  const made = await coded(
    db.batch<{ id: number }>([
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
    ]),
  );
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

/** Gives a player a new password, which signs them out everywhere. `proof` is what let them, and
 * has to hold still: another change may have come first. */
async function renew(
  db: D1Database,
  id: number,
  password: string,
  proof: string,
  value: string,
): Promise<Known> {
  const [renewed] = await db.batch([
    db
      .prepare(`UPDATE players SET password=?1, tries=0 WHERE id=?2 AND ${proof}`)
      .bind(password, id, value),
    db.prepare('DELETE FROM sessions WHERE player=? AND changes()=1').bind(id),
  ]);
  if (!renewed!.meta.changes) throw new Fault('changed', 409);
  return { id, password };
}

/** Sets the password of whoever claimed a DSP, by the address they claimed it with. */
export async function resetByEmail(db: D1Database, sent: Sent, now: number) {
  const address = await provenBy(db, sent.pass, now);
  const dsp = await dspByCode(db, sent.code);
  const row = await db
    .prepare('SELECT id FROM players WHERE dsp=? AND email=?')
    .bind(dsp.id, address)
    .first<{ id: number }>();
  if (!row) throw new Fault('changed', 409);
  const password = await lock(names.password(sent));
  await spend(db, sent.pass);
  return renew(db, row.id, password, 'email=?3', address);
}

/** Whose password a reset link sets. */
export async function resetting(db: D1Database, token: string, now: number) {
  const row = await db
    .prepare(
      `SELECT player.id, player.username, dsps.code, dsps.name FROM resets reset
       JOIN players player ON player.id=reset.player JOIN dsps ON dsps.id=player.dsp
       WHERE reset.token=? AND reset.expires_at>?`,
    )
    .bind(await digest(token), now)
    .first<{ id: number; username: string; code: string; name: string }>();
  if (!row) throw new Fault('no_reset', 404);
  return row;
}

export async function resetByLink(db: D1Database, token: string, sent: Sent, now: number) {
  const { id } = await resetting(db, token, now);
  const password = await lock(names.password(sent));
  const linked = 'EXISTS (SELECT 1 FROM resets WHERE player=?2 AND token=?3)';
  return renew(db, id, password, linked, await digest(token));
}

/** Changes a player's own password, for one who knows the old. */
export async function changePassword(db: D1Database, player: Player, sent: Sent, now: number) {
  const { id, password } = await sure(db, player, sent, now);
  return renew(db, id, await lock(names.password(sent, 'next')), 'password=?3', password);
}

/** Changes what a player is called. */
export async function rename(db: D1Database, { id, dsp }: Player, sent: Sent, now: number) {
  const username = names.username(sent);
  const [first, last] = [names.personName(sent, 'first'), names.personName(sent, 'last')];
  await named(db, dsp.id, username, () =>
    db
      .prepare('UPDATE players SET username=?, first_name=?, last_name=? WHERE id=?')
      .bind(username, first, last, id)
      .run(),
  );
  await doubt(db, id, username, now);
}

/** Moves a player to the DSP whose invite they have, which may be the one they were removed from:
 * an invite lets anyone in. They join it now. Their scores go along, and what they earned for the
 * DSP they leave stays in its total, which a game played at any time has no part in. */
export async function move(db: D1Database, player: Player, sent: Sent, now: number) {
  const dsp = await invitedTo(db, sent.invite);
  if (dsp.id === player.dsp.id && !player.removed) return;
  const username = sent.username === undefined ? player.username : names.username(sent);
  if (player.role === 'owner') throw new Fault('owner', 409);
  await admit(db, dsp.id, username, player.id);
  const [moved] = await named(db, dsp.id, username, () =>
    db.batch([
      db
        .prepare(
          `UPDATE players SET dsp=?1, username=?4, role='player', email=NULL, removed_at=NULL,
             created_at=?5
           WHERE id=?3 AND dsp=?6 AND role<>'owner' AND ${LETS_IN}`,
        )
        .bind(dsp.id, dsp.invite, player.id, username, now, player.dsp.id),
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
             AND game NOT IN (SELECT value FROM json_each(?3))
           ON CONFLICT DO UPDATE SET points=points+excluded.points, share=share+excluded.share`,
        )
        .bind(player.id, player.dsp.id, JSON.stringify(Object.keys(ANYTIME))),
      // What is said of them goes along, so it isn't said again of them there.
      db
        .prepare(
          'UPDATE OR REPLACE reports SET dsp=?1 WHERE player=?2 AND ?1=(SELECT dsp FROM players WHERE id=?2)',
        )
        .bind(dsp.id, player.id),
    ]),
  );
  if (!moved!.meta.changes) {
    await invitedTo(db, sent.invite);
    await admit(db, dsp.id, username, player.id);
    throw new Fault('changed', 409);
  }
  if (username !== player.username) await doubt(db, player.id, username, now);
}

/** Deletes a player and everything of theirs. */
export async function leave(db: D1Database, player: Player, sent: Sent, now: number) {
  if (player.role === 'owner') throw new Fault('owner', 409);
  await sure(db, player, sent, now);
  const { meta } = await db
    .prepare("DELETE FROM players WHERE id=? AND role<>'owner'")
    .bind(player.id)
    .run();
  if (!meta.changes) throw new Fault('owner', 409);
}
