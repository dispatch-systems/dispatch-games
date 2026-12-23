import type { Sent } from '../games/daily.ts';
import { doubt, named, sure } from './accounts.ts';
import { Fault } from './fault.ts';
import * as names from './names.ts';
import type { Player } from './session.ts';
import { digest, short } from './tokens.ts';

/** How long a reset link works. */
const RESET_LASTS = 24 * 60 * 60_000;

/** Someone at a DSP, as its owner and managers see them. */
export interface Listed {
  id: number;
  username: string;
  first: string;
  last: string;
  role: Player['role'];
  joined: number;
}

const only = (player: Player, ...roles: Player['role'][]) => {
  if (!roles.includes(player.role)) throw new Fault('forbidden', 403);
};

/** Everyone at the DSP, what is waiting on the platform owner, and the end of its invite link. */
export async function players(db: D1Database, player: Player) {
  only(player, 'owner', 'manager');
  const [mates, dsp] = await db.batch([
    db
      .prepare(
        `SELECT id, username, first_name AS first, last_name AS last, role, created_at AS joined
         FROM players WHERE dsp=? AND removed_at IS NULL ORDER BY created_at, id`,
      )
      .bind(player.dsp),
    db.prepare('SELECT invite, wanted FROM dsps WHERE id=?').bind(player.dsp),
  ]);
  const { invite, wanted } = dsp!.results[0] as { invite: string; wanted: string | null };
  return {
    players: mates!.results as Listed[],
    invite,
    wanted: wanted ? (JSON.parse(wanted) as object) : null,
  };
}

/** Someone at the player's DSP whom they may manage: an owner everyone else, and a manager those
 * who are neither. */
async function managed(db: D1Database, player: Player, id: unknown) {
  only(player, 'owner', 'manager');
  const row = await db
    .prepare('SELECT id, role FROM players WHERE id=? AND dsp=? AND removed_at IS NULL')
    .bind(Number(id), player.dsp)
    .first<{ id: number; role: Player['role'] }>();
  if (!row) throw new Fault('no_player', 404);
  if (row.id === player.id || (player.role === 'manager' && row.role !== 'player'))
    throw new Fault('forbidden', 403);
  return row;
}

export async function renamePlayer(
  db: D1Database,
  player: Player,
  id: unknown,
  sent: Sent,
  now: number,
) {
  const mate = await managed(db, player, id);
  const username = names.username(sent);
  await named(db, player.dsp, username, () =>
    db.prepare('UPDATE players SET username=? WHERE id=?').bind(username, mate.id).run(),
  );
  await doubt(db, mate.id, username, now);
}

/** Makes a player a manager, or a manager a player. */
export async function setRole(db: D1Database, player: Player, id: unknown, { role }: Sent) {
  only(player, 'owner');
  const mate = await managed(db, player, id);
  if (role !== 'manager' && role !== 'player') throw new Fault('invalid', 400);
  await db.prepare('UPDATE players SET role=? WHERE id=?').bind(role, mate.id).run();
}

/** Hands the DSP over. Whoever had it stays on as a manager. */
export async function handOver(db: D1Database, player: Player, id: unknown, sent: Sent) {
  only(player, 'owner');
  const mate = await managed(db, player, id);
  await sure(db, player, sent);
  await db.batch([
    db.prepare("UPDATE players SET role='manager' WHERE id=?").bind(player.id),
    db.prepare("UPDATE players SET role='owner' WHERE id=?").bind(mate.id),
  ]);
}

/** Takes a player out of the DSP and signs them out. They may still sign in, to move. */
export async function removePlayer(db: D1Database, player: Player, id: unknown, now: number) {
  const mate = await managed(db, player, id);
  await db.batch([
    db.prepare("UPDATE players SET removed_at=?, role='player' WHERE id=?").bind(now, mate.id),
    db.prepare('DELETE FROM sessions WHERE player=?').bind(mate.id),
  ]);
}

/** Makes a link that lets a player set a new password, once. An older one stops working. */
export async function resetLink(db: D1Database, player: Player, id: unknown, now: number) {
  const mate = await managed(db, player, id);
  const token = short(12);
  await db.batch([
    db.prepare("DELETE FROM passes WHERE kind='reset' AND subject=?").bind(String(mate.id)),
    db
      .prepare("INSERT INTO passes (token, kind, subject, expires_at) VALUES (?, 'reset', ?, ?)")
      .bind(await digest(token), String(mate.id), now + RESET_LASTS),
  ]);
  return { token };
}

/** Ends the DSP's invite link and makes another. */
export async function replaceInvite(db: D1Database, player: Player) {
  only(player, 'owner', 'manager');
  const invite = short(6);
  await db.prepare('UPDATE dsps SET invite=? WHERE id=?').bind(invite, player.dsp).run();
  return { invite };
}

/** Changes the DSP's name, code or station. A verified DSP's waits to be approved, as it is what
 * other DSPs know it by. */
export async function editDsp(db: D1Database, player: Player, sent: Sent) {
  only(player, 'owner');
  const wanted = { name: names.dspName(sent), station: names.station(sent) };
  const dsp = await db
    .prepare('SELECT code, name, station, verified FROM dsps WHERE id=?')
    .bind(player.dsp)
    .first<{ code: string; name: string; station: string; verified: number }>();
  // Its own code may be one that is no longer given out.
  const code = String(sent.code).trim().toUpperCase() === dsp!.code ? dsp!.code : names.code(sent);
  const same = code === dsp!.code && wanted.name === dsp!.name && wanted.station === dsp!.station;
  const taken = await db
    .prepare('SELECT 1 FROM dsps WHERE code=? AND id<>?')
    .bind(code, player.dsp)
    .first();
  if (taken) throw new Fault('code_taken', 409);
  if (dsp!.verified) {
    const waiting = same ? null : JSON.stringify({ code, ...wanted });
    await db.prepare('UPDATE dsps SET wanted=? WHERE id=?').bind(waiting, player.dsp).run();
    return { waiting: !same };
  }
  await db
    .prepare('UPDATE dsps SET code=?, name=?, station=? WHERE id=?')
    .bind(code, wanted.name, wanted.station, player.dsp)
    .run();
  return { waiting: false };
}

/** Deletes a DSP with everyone in it. */
export async function deleteDsp(db: D1Database, player: Player, sent: Sent) {
  only(player, 'owner');
  await sure(db, player, sent);
  await db.prepare('DELETE FROM dsps WHERE id=?').bind(player.dsp).run();
}
