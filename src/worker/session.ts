import type { Player } from '../api.ts';
import { Fault } from './fault.ts';
import { digest, token } from './tokens.ts';

const COOKIE = '__Host-session';
/** Tells the site's own pages who may be signed in, as they can't read the other. */
const SIGN = 'signed-in';
const DAY = 86_400_000;
/** The longest a browser keeps a cookie, in days. */
const LASTS = 400;
/** How long before a sign-in in use is put off to last that long again. */
const RENEW = 30 * DAY;
/** The most browsers a player is signed in with. One more signs out the one renewed the longest ago,
 * which may be in use, so it is more than anyone signs in with between two renewals. */
const MOST = 100;

/** A cookie for a browser to hold for some seconds. */
export const cookie = (name: string, value: string, seconds: number) =>
  `${name}=${value}; Path=/; Max-Age=${seconds}; HttpOnly; Secure; SameSite=Lax`;
const both = (value: string, sign: string, seconds: number) => [
  cookie(COOKIE, value, seconds),
  `${SIGN}=${sign}; Path=/; Max-Age=${seconds}; Secure; SameSite=Lax`,
];
const kept = (value: string, player: number) => both(value, String(player), (LASTS * DAY) / 1000);
/** Ends the browser's own copies. */
export const NO_COOKIES = both('', '', 0);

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

/** Signs a player in, and gives who they are, the cookies that keep them so, and what `reads` asked
 * of the database, which is a trip away. What the cookie begins with is the same in all of a player's
 * browsers, and nobody else can tell it. A password changed since they were known signs everyone out,
 * so it keeps them out too. */
export async function signIn(
  db: D1Database,
  { id, password }: Known,
  now: number,
  reads: (who: Who) => D1PreparedStatement[] = () => [],
) {
  const value = `${await digest(`${id} ${password}`)}.${token()}`;
  const key = await digest(value);
  const [made, , , whose, ...read] = await db.batch([
    db
      .prepare(
        `INSERT INTO sessions (token, player, renewed_at)
         SELECT ?, id, ? FROM players WHERE id=? AND password=?`,
      )
      .bind(key, now, id, password),
    db
      .prepare(
        `DELETE FROM sessions WHERE token IN (
           SELECT token FROM sessions WHERE player=? ORDER BY renewed_at DESC LIMIT -1 OFFSET ${MOST}
         )`,
      )
      .bind(id),
    // The wrong passwords before it are forgotten.
    db
      .prepare('UPDATE players SET tries=0 WHERE id=? AND password=? AND tries>0')
      .bind(id, password),
    sessionAt(db, key, now),
    ...reads(byId({ id })),
  ]);
  if (!made!.meta.changes) throw new Fault('wrong_password', 422);
  return { player: playerOf(whose!)!.player, read, cookies: kept(value, id) };
}

function sessionOf(request: Request) {
  const value = held(request, COOKIE);
  if (!value) throw new Fault('signed_out', 401);
  return value;
}

/** Whose session a request sent, by what its cookie begins with. Nobody has looked it up yet, but
 * one that was changed is nobody's. */
export const holderOf = (request: Request) => sessionOf(request).split('.')[0]!;

/** Refuses what a page asks for someone else. It says whose it is, as another of the browser's may
 * have signed someone in since. */
function meantFor(request: Request, player: number) {
  const meant = request.headers.get('x-player');
  if (meant && Number(meant) !== player) throw new Fault('other_player', 409);
}

/** A player as a statement finds them: `key` is its ?1, and `id` and `dsp` go in its SQL. */
export interface Who {
  key: number | string;
  id: string;
  dsp: string;
}
const found = (key: Who['key'], id: string): Who => ({
  key,
  id,
  dsp: `(SELECT dsp FROM players WHERE id=${id})`,
});
export const byId = ({ id }: { id: number }) => found(id, '?1');
/** By the session a request sent, before anyone knows whose it is, if it is anyone's. */
const bySession = (key: string) => found(key, '(SELECT player FROM sessions WHERE token=?1)');

/** Reads a session, and whose it is. */
const sessionAt = (db: D1Database, key: string, now: number) =>
  db
    .prepare(
      `SELECT player.id, player.username, player.first_name AS first, player.last_name AS last,
         player.role, player.removed_at IS NOT NULL AS removed, player.dsp, dsps.code, dsps.name,
         dsps.station, dsps.verified, iif(player.role='player', NULL, dsps.invite) AS invite,
         session.renewed_at AS renewed, instr(player.password, '.')>0 AS hasPassword,
         told.id IS NOT NULL AS linked, iif(member.here, told.home, NULL) AS home
       FROM sessions session JOIN players player ON player.id=session.player
       JOIN dsps ON dsps.id=player.dsp
       LEFT JOIN dispatch_dsps told ON told.dsp=dsps.id AND told.is_on=1
       LEFT JOIN dispatch_members member ON member.player=player.id AND member.dsp=told.id
       WHERE session.token=? AND session.renewed_at>?`,
    )
    .bind(key, now - LASTS * DAY);

function playerOf({ results: [row] }: D1Result) {
  if (!row) return undefined;
  const {
    renewed,
    removed,
    hasPassword,
    dsp,
    code,
    name,
    station,
    verified,
    linked,
    invite,
    ...rest
  } = row as Omit<Player, 'removed' | 'hasPassword' | 'dsp'> &
    Pick<Player['dsp'], 'code' | 'name' | 'station' | 'invite'> &
    Record<'removed' | 'hasPassword' | 'dsp' | 'verified' | 'linked' | 'renewed', number>;
  const at = { id: dsp, code, name, station, verified: !!verified, linked: !!linked, invite };
  const player = { ...rest, removed: !!removed, hasPassword: !!hasPassword, dsp: at };
  return { player, renewed };
}

/** Who sent the request, and the cookies to renew theirs with when that is due. A page that doesn't
 * say whose it asks for may be about to let in someone else, whose cookies those would replace. The
 * database is a trip away, so what `reads` asks of it goes along, and is given only once someone is
 * signed in. */
export async function signedIn(
  db: D1Database,
  request: Request,
  now: number,
  reads: (who: Who) => D1PreparedStatement[],
) {
  const value = sessionOf(request);
  const key = await digest(value);
  const [whose, ...read] = await db.batch([sessionAt(db, key, now), ...reads(bySession(key))]);
  const found = playerOf(whose!);
  if (!found) throw new Fault('signed_out', 401);
  const { player, renewed } = found;
  meantFor(request, player.id);
  if (renewed > now - RENEW || !request.headers.has('x-player')) return { player, read };
  await db.prepare('UPDATE sessions SET renewed_at=? WHERE token=?').bind(now, key).run();
  return { player, read, renew: kept(value, player.id) };
}

/** Signs this browser out. */
export async function signOut(db: D1Database, request: Request) {
  const value = held(request, COOKIE);
  if (!value) return;
  const key = await digest(value);
  const row = await db
    .prepare('SELECT player FROM sessions WHERE token=?')
    .bind(key)
    .first<{ player: number }>();
  if (!row) return;
  meantFor(request, row.player);
  await db.prepare('DELETE FROM sessions WHERE token=?').bind(key).run();
}
