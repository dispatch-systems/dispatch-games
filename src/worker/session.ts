import { Fault } from './fault.ts';
import { digest, token } from './tokens.ts';

/** Who is signed in, which the site shows them. */
export interface Player {
  id: number;
  username: string;
  first: string;
  last: string;
  role: 'owner' | 'manager' | 'player';
  /** Removed from the DSP, and signed in only to move to another or to go. */
  removed: boolean;
  dsp: { id: number; code: string; name: string; station: string; verified: boolean };
}

const COOKIE = '__Host-session';
const DAY = 86_400_000;
/** The longest a browser keeps a cookie, in days. */
const LASTS = 400;
/** How long before a sign-in in use is put off to last that long again. */
const RENEW = 30 * DAY;

/** A cookie for a browser to hold for some seconds. */
export const cookie = (name: string, value: string, seconds: number) =>
  `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
const kept = (value: string) => cookie(COOKIE, value, (LASTS * DAY) / 1000);
/** Ends the browser's own copy. */
export const NO_COOKIE = cookie(COOKIE, '', 0);

/** What a request's browser holds by a name. */
export function held(request: Request, name: string) {
  const cookies = (request.headers.get('cookie') ?? '').split('; ');
  return cookies.find((each) => each.startsWith(`${name}=`))?.slice(name.length + 1);
}

/** Who may be signed in, and their password as it was kept when that was found out. */
export interface Known {
  id: number;
  password: string;
}

/** Signs a player in, and gives the cookie that keeps them so. A password changed since they were
 * known signs everyone out, so it keeps them out too. */
export async function signIn(db: D1Database, { id, password }: Known, now: number) {
  const value = token();
  const { meta } = await db
    .prepare(
      `INSERT INTO sessions (token, player, renewed_at)
       SELECT ?, id, ? FROM players WHERE id=? AND password=?`,
    )
    .bind(await digest(value), now, id, password)
    .run();
  if (!meta.changes) throw new Fault('wrong_password', 422);
  return kept(value);
}

/** Who sent the request, and the cookie to renew theirs with when that is due. */
export async function signedIn(db: D1Database, request: Request, now: number) {
  const value = held(request, COOKIE);
  if (!value) throw new Fault('signed_out', 401);
  const key = await digest(value);
  const row = await db
    .prepare(
      `SELECT player.id, player.username, player.first_name AS first, player.last_name AS last,
         player.role, player.removed_at IS NOT NULL AS removed, player.dsp, dsps.code, dsps.name,
         dsps.station, dsps.verified, session.renewed_at AS renewed
       FROM sessions session JOIN players player ON player.id=session.player
       JOIN dsps ON dsps.id=player.dsp
       WHERE session.token=? AND session.renewed_at>?`,
    )
    .bind(key, now - LASTS * DAY)
    .first<
      Omit<Player, 'removed' | 'dsp'> &
        Pick<Player['dsp'], 'code' | 'name' | 'station'> &
        Record<'removed' | 'dsp' | 'verified' | 'renewed', number>
    >();
  if (!row) throw new Fault('signed_out', 401);
  const { renewed, removed, dsp: id, code, name, station, verified, ...rest } = row;
  const dsp = { id, code, name, station, verified: !!verified };
  const player: Player = { ...rest, removed: !!removed, dsp };
  if (renewed > now - RENEW) return { player };
  await db.prepare('UPDATE sessions SET renewed_at=? WHERE token=?').bind(now, key).run();
  return { player, renew: kept(value) };
}

/** Signs this browser out. */
export async function signOut(db: D1Database, request: Request) {
  const value = held(request, COOKIE);
  if (value)
    await db
      .prepare('DELETE FROM sessions WHERE token=?')
      .bind(await digest(value))
      .run();
}
