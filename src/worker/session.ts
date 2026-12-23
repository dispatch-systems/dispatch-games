import { Fault } from './fault.ts';
import { digest, token } from './tokens.ts';

/** Who is signed in. */
export interface Player {
  id: number;
  dsp: number;
  username: string;
  role: 'owner' | 'manager' | 'player';
  /** Removed from the DSP, and signed in only to move to another or to go. */
  removed: boolean;
}

const COOKIE = '__Host-session';
const DAY = 86_400_000;
/** The longest a browser keeps a cookie, in days. */
const LASTS = 400;
/** How long before a sign-in in use is put off to last that long again. */
const RENEW = 30 * DAY;

const cookie = (value: string, days: number) =>
  `${COOKIE}=${value}; Path=/; Max-Age=${days * 86_400}; HttpOnly; Secure; SameSite=Lax`;
/** Ends the browser's own copy. */
export const NO_COOKIE = cookie('', 0);

function held(request: Request) {
  const cookies = (request.headers.get('cookie') ?? '').split('; ');
  return cookies.find((each) => each.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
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
  return cookie(value, LASTS);
}

/** Who sent the request, and the cookie to renew theirs with when that is due. */
export async function signedIn(db: D1Database, request: Request, now: number) {
  const value = held(request);
  if (!value) throw new Fault('signed_out', 401);
  const key = await digest(value);
  const row = await db
    .prepare(
      `SELECT player.id, player.dsp, player.username, player.role, player.removed_at AS removed,
         session.renewed_at AS renewed
       FROM sessions session JOIN players player ON player.id=session.player
       WHERE session.token=? AND session.renewed_at>?`,
    )
    .bind(key, now - LASTS * DAY)
    .first<Omit<Player, 'removed'> & { removed: number | null; renewed: number }>();
  if (!row) throw new Fault('signed_out', 401);
  const { renewed, removed, ...rest } = row;
  const player: Player = { ...rest, removed: removed !== null };
  if (renewed > now - RENEW) return { player };
  await db.prepare('UPDATE sessions SET renewed_at=? WHERE token=?').bind(now, key).run();
  return { player, renew: cookie(value, LASTS) };
}

/** Signs this browser out. */
export async function signOut(db: D1Database, request: Request) {
  const value = held(request);
  if (value)
    await db
      .prepare('DELETE FROM sessions WHERE token=?')
      .bind(await digest(value))
      .run();
}
