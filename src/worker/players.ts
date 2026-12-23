import type { Dsp, Mate, Player, Players } from '../api.ts';
import type { Sent } from '../games/daily.ts';
import { checkShortCode, coded, doubt, INVITE, named, sure } from './accounts.ts';
import { Fault } from './fault.ts';
import * as names from './names.ts';
import { digest, short } from './tokens.ts';

/** How long a reset link works. */
const RESET_LASTS = 24 * 60 * 60_000;

const only = (player: Player, ...roles: Player['role'][]) => {
  if (!roles.includes(player.role)) throw new Fault('forbidden', 403);
};

/** What an owner does to the DSP itself, which for a linked one is done on Dispatch. */
const own = (player: Player) => {
  only(player, 'owner');
  if (player.dsp.linked) throw new Fault('forbidden', 403);
};
/** Holds while the DSP ?1 isn't linked. */
const UNLINKED = 'NOT EXISTS (SELECT 1 FROM dispatch_dsps WHERE dsp=?1 AND is_on=1)';

/** Everyone at the DSP, what is waiting on the platform owner, and the end of its invite link. */
export async function players(db: D1Database, player: Player): Promise<Players> {
  only(player, 'owner', 'manager');
  const [mates, dsp] = await db.batch([
    db
      .prepare(
        `SELECT id, username, first_name AS first, last_name AS last, role, created_at AS joined
         FROM players WHERE dsp=? AND removed_at IS NULL ORDER BY created_at, id`,
      )
      .bind(player.dsp.id),
    db.prepare('SELECT invite, wanted FROM dsps WHERE id=?').bind(player.dsp.id),
  ]);
  const { invite, wanted } = dsp!.results[0] as { invite: string; wanted: string | null };
  return {
    players: mates!.results as unknown as Mate[],
    invite,
    wanted: wanted ? (JSON.parse(wanted) as Dsp) : null,
  };
}

/** Someone at the player's DSP whom they may manage: an owner everyone else, and a manager those
 * who are neither. */
async function managed(db: D1Database, player: Player, id: unknown) {
  only(player, 'owner', 'manager');
  const row = await db
    .prepare('SELECT id, role FROM players WHERE id=? AND dsp=? AND removed_at IS NULL')
    .bind(Number(id), player.dsp.id)
    .first<{ id: number; role: Player['role'] }>();
  if (!row) throw new Fault('gone', 404);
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
  await named(db, player.dsp.id, username, () =>
    db
      .prepare('UPDATE players SET username=? WHERE id=? AND dsp=?')
      .bind(username, mate.id, player.dsp.id)
      .run(),
  );
  await doubt(db, mate.id, username, now);
}

/** Makes a player a manager, or a manager a player. */
export async function setRole(db: D1Database, player: Player, id: unknown, { role }: Sent) {
  only(player, 'owner');
  const mate = await managed(db, player, id);
  if (role !== 'manager' && role !== 'player') throw new Fault('invalid', 400);
  await db
    .prepare("UPDATE players SET role=? WHERE id=? AND dsp=? AND role<>'owner'")
    .bind(role, mate.id, player.dsp.id)
    .run();
}

/** Hands the DSP over. Whoever had it stays on as a manager. */
export async function handOver(
  db: D1Database,
  player: Player,
  id: unknown,
  sent: Sent,
  now: number,
) {
  own(player);
  const mate = await managed(db, player, id);
  await sure(db, player, sent, now);
  // Either may have moved or handed over since, and the DSP always has one owner.
  const [, taken] = await db.batch([
    db
      .prepare(
        `UPDATE players SET role='manager' WHERE dsp=?1 AND id=?2 AND role='owner' AND ${UNLINKED}
         AND EXISTS (
           SELECT 1 FROM players mate WHERE mate.id=?3 AND mate.dsp=?1 AND mate.removed_at IS NULL
         )`,
      )
      .bind(player.dsp.id, player.id, mate.id),
    db
      .prepare("UPDATE players SET role='owner' WHERE id=? AND dsp=? AND changes()=1")
      .bind(mate.id, player.dsp.id),
  ]);
  if (!taken!.meta.changes) throw new Fault('changed', 409);
}

/** Takes a player out of the DSP and signs them out. They may still sign in, to move. */
export async function removePlayer(db: D1Database, player: Player, id: unknown, now: number) {
  const mate = await managed(db, player, id);
  await db.batch([
    db
      .prepare(
        "UPDATE players SET removed_at=?, role='player' WHERE id=? AND dsp=? AND role<>'owner'",
      )
      .bind(now, mate.id, player.dsp.id),
    db.prepare('DELETE FROM sessions WHERE player=? AND changes()=1').bind(mate.id),
  ]);
}

/** Makes a link that lets a player set a new password, once. An older one stops working. */
export async function resetLink(db: D1Database, player: Player, id: unknown, now: number) {
  const mate = await managed(db, player, id);
  const token = short(12);
  await db
    .prepare(
      `INSERT INTO resets (player, token, expires_at)
       SELECT id, ?, ? FROM players WHERE id=? AND dsp=? AND role=?
       ON CONFLICT (player) DO UPDATE SET token=excluded.token, expires_at=excluded.expires_at`,
    )
    .bind(await digest(token), now + RESET_LASTS, mate.id, player.dsp.id, mate.role)
    .run();
  return { token };
}

/** Ends the DSP's invite link and makes another. */
export async function replaceInvite(db: D1Database, player: Player) {
  only(player, 'owner', 'manager');
  const invite = short(INVITE);
  await db.prepare('UPDATE dsps SET invite=? WHERE id=?').bind(invite, player.dsp.id).run();
  return { invite };
}

/** Changes the DSP's name, code or station. A verified DSP's waits to be approved, as it is what
 * other DSPs know it by. */
export async function editDsp(db: D1Database, player: Player, sent: Sent) {
  own(player);
  const wanted = { name: names.dspName(sent), station: names.station(sent) };
  const { dsp } = player;
  // Its own code may be one that is no longer given out.
  const code = String(sent.code).trim().toUpperCase() === dsp.code ? dsp.code : names.code(sent);
  const same = code === dsp.code && wanted.name === dsp.name && wanted.station === dsp.station;
  if (code !== dsp.code) await checkShortCode(db, code, dsp.id);
  if (dsp.verified) {
    const waiting = same ? null : JSON.stringify({ code, ...wanted });
    await db
      .prepare(`UPDATE dsps SET wanted=?2 WHERE id=?1 AND ${UNLINKED}`)
      .bind(dsp.id, waiting)
      .run();
    return { waiting: !same };
  }
  const { meta } = await coded(
    db
      .prepare(
        `UPDATE dsps SET code=?2, name=?3, station=?4 WHERE id=?1 AND verified=0 AND ${UNLINKED}`,
      )
      .bind(dsp.id, code, wanted.name, wanted.station)
      .run(),
  );
  if (!meta.changes) throw new Fault('changed', 409);
  return { waiting: false };
}

/** Deletes a DSP with everyone in it. */
export async function deleteDsp(db: D1Database, player: Player, sent: Sent, now: number) {
  own(player);
  await sure(db, player, sent, now);
  const { meta } = await db
    .prepare(
      `DELETE FROM dsps WHERE id=?1 AND ${UNLINKED}
       AND EXISTS (SELECT 1 FROM players WHERE id=?2 AND dsp=?1 AND role='owner')`,
    )
    .bind(player.dsp.id, player.id)
    .run();
  if (!meta.changes) throw new Fault('forbidden', 403);
}
