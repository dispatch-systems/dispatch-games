import type { Sent } from '../games/daily.ts';
import { DAILY } from '../games/servers.ts';
import { coded } from './accounts.ts';
import { dayAt } from './clock.ts';
import { Fault } from './fault.ts';
import * as names from './names.ts';
import { players, renamePlayer, resetLink } from './players.ts';
import { cookie, held, type Player } from './session.ts';
import { OVERALL } from './team.ts';
import { digest, token } from './tokens.ts';

/** How long the platform owner stays signed in. */
const LASTS = 12 * 60 * 60_000;
/** How many players a DSP has before it is put up to be verified. */
const ENOUGH = 3;
const COOKIE = '__Host-admin';

/** Signs the platform owner in by a link that works once, which only their own tools make. */
export async function open(db: D1Database, sent: Sent, now: number) {
  const value = token();
  const [opened] = await db.batch([
    db
      .prepare("DELETE FROM admins WHERE token=? AND kind='opening' AND expires_at>?")
      .bind(await digest(String(sent.token)), now),
    db
      .prepare(
        "INSERT INTO admins (token, kind, expires_at) SELECT ?, 'session', ? WHERE changes()=1",
      )
      .bind(await digest(value), now + LASTS),
  ]);
  if (!opened!.meta.changes) throw new Fault('signed_out', 401);
  return cookie(COOKIE, value, LASTS / 1000);
}

/** Refuses anyone but the platform owner. */
export async function only(db: D1Database, request: Request, now: number) {
  const row = await db
    .prepare("SELECT 1 FROM admins WHERE token=? AND kind='session' AND expires_at>?")
    .bind(await digest(held(request, COOKIE) ?? ''), now)
    .first();
  if (!row) throw new Fault('signed_out', 401);
}

/** A DSP as its owner has it, for what the platform owner does as they would. */
async function ownerOf(db: D1Database, dsp: unknown): Promise<Player> {
  const row = await db
    .prepare('SELECT id, code, name, station, verified FROM dsps WHERE id=?')
    .bind(Number(dsp))
    .first<Omit<Player['dsp'], 'verified'> & { verified: number }>();
  if (!row) throw new Fault('no_dsp', 404);
  const nobody = { id: 0, username: '', first: '', last: '', removed: false } as const;
  return { ...nobody, role: 'owner', dsp: { ...row, verified: !!row.verified } };
}

/** The DSP a player is at, as `ownerOf` has it. */
async function ownerOver(db: D1Database, player: unknown) {
  const row = await db
    .prepare('SELECT dsp FROM players WHERE id=?')
    .bind(Number(player))
    .first<{ dsp: number }>();
  if (!row) throw new Fault('no_player', 404);
  return ownerOf(db, row.dsp);
}

/** A DSP, as the platform owner sees it. */
export interface Listed {
  id: number;
  code: string;
  name: string;
  station: string;
  verified: boolean;
  /** Up to be verified: it has the players, and nobody has declined it. */
  waiting: boolean;
  /** What a verified one asks to be called. */
  wanted: { code: string; name: string; station: string } | null;
  /** Its owner's address, where they gave one. */
  email: string | null;
  players: number;
}
/** Something to look at. Without a `username` it is about the DSP. */
export interface Report {
  id: number;
  kind: 'username' | 'scores' | 'dsp';
  dsp: { id: number; code: string; name: string };
  player: number | null;
  username: string | null;
  /** The game, or the address of who says the DSP is theirs. */
  detail: string;
  /** For `scores`, how many days in a row were perfect. */
  days: number | null;
}
/** Everything the platform owner looks after. */
export interface Overview {
  dsps: Listed[];
  games: { game: string; shown: boolean; played: number; left: number | null }[];
  reports: Report[];
}

export async function overview(db: D1Database, now: number): Promise<Overview> {
  const [dsps, hidden, played, left, reports] = await db.batch([
    db.prepare(
      `SELECT dsps.id, code, name, station, verified, declined_at AS declined, wanted,
           max(iif(role='owner', email, NULL)) AS email, count(player.id) AS players
         FROM dsps LEFT JOIN players player ON player.dsp=dsps.id AND player.removed_at IS NULL
         GROUP BY dsps.id ORDER BY code`,
    ),
    db.prepare('SELECT game FROM hidden'),
    db
      .prepare('SELECT game, count(*) AS count FROM scores WHERE period=? GROUP BY game')
      .bind(dayAt(now)),
    db
      .prepare(
        `SELECT game, count(*) AS count FROM lists
         WHERE uses=0 AND retired=0 AND game IN (SELECT value FROM json_each(?)) GROUP BY game`,
      )
      .bind(JSON.stringify(Object.keys(DAILY).filter((game) => DAILY[game]!.once))),
    db.prepare(
      `SELECT report.id, report.kind, report.detail, dsps.id AS dsp, dsps.code, dsps.name,
         player.id AS player, player.username, record.perfect AS days
       FROM reports report LEFT JOIN players player ON player.id=report.player
       JOIN dsps ON dsps.id=coalesce(player.dsp, report.dsp)
       LEFT JOIN records record ON record.player=player.id AND record.game=report.detail
       ORDER BY report.created_at, report.id`,
    ),
  ]);
  type Counted = { game: string; count: number }[];
  const counted = (found: D1Result, game: string) =>
    (found.results as Counted).find((each) => each.game === game)?.count ?? 0;
  const off = (hidden!.results as { game: string }[]).map(({ game }) => game);
  return {
    dsps: (dsps!.results as unknown as DspRow[]).map(({ declined, wanted, verified, ...dsp }) => ({
      ...dsp,
      verified: !!verified,
      waiting: !verified && declined === null && dsp.players >= ENOUGH,
      wanted: wanted ? (JSON.parse(wanted) as Listed['wanted']) : null,
    })),
    games: Object.entries(DAILY).map(([game, { once }]) => ({
      game,
      shown: !off.includes(game),
      played: counted(played!, game),
      left: once ? counted(left!, game) : null,
    })),
    reports: (reports!.results as unknown as ReportRow[]).map(({ dsp, code, name, ...report }) => ({
      ...report,
      dsp: { id: dsp, code, name },
    })),
  };
}
type DspRow = Omit<Listed, 'verified' | 'waiting' | 'wanted'> & {
  verified: number;
  declined: number | null;
  wanted: string | null;
};
type ReportRow = Omit<Report, 'dsp'> & { dsp: number; code: string; name: string };

/** Writes down what was done. The boards are made again, for what it changes on them. */
const noted = (db: D1Database, action: string, subject: string, now: number) => [
  db
    .prepare('INSERT INTO admin_log (action, subject, created_at) VALUES (?, ?, ?)')
    .bind(action, subject, now),
  db.prepare('DELETE FROM boards'),
];

/** Puts a DSP on the boards other DSPs see, or keeps it off them. */
export async function verify(db: D1Database, id: unknown, { verified }: Sent, now: number) {
  const { dsp } = await ownerOf(db, id);
  await db.batch([
    db
      .prepare('UPDATE dsps SET verified=?, declined_at=?, wanted=NULL WHERE id=?')
      .bind(Number(verified === true), verified === true ? null : now, dsp.id),
    ...noted(db, verified === true ? 'verify' : 'unverify', dsp.code, now),
  ]);
}

/** Lets a verified DSP be called what it asked to be, or not. */
export async function answerWanted(db: D1Database, id: unknown, { approved }: Sent, now: number) {
  const { dsp } = await ownerOf(db, id);
  const change =
    approved === true
      ? `code=wanted->>'code', name=wanted->>'name', station=wanted->>'station', wanted=NULL`
      : 'wanted=NULL';
  await coded(
    db.batch([
      db.prepare(`UPDATE dsps SET ${change} WHERE id=? AND wanted IS NOT NULL`).bind(dsp.id),
      ...noted(db, approved === true ? 'approve' : 'refuse', dsp.code, now),
    ]),
  );
}

/** Gives a DSP another short code, as when its own is someone else's. */
export async function recode(db: D1Database, id: unknown, sent: Sent, now: number) {
  const { dsp } = await ownerOf(db, id);
  const code = names.code(sent);
  await coded(
    db.batch([
      db.prepare('UPDATE dsps SET code=? WHERE id=?').bind(code, dsp.id),
      ...noted(db, 'code', `${dsp.code} ${code}`, now),
    ]),
  );
}

/** Shows a game, or hides it. */
export async function show(db: D1Database, game: string, { shown }: Sent, now: number) {
  if (!Object.hasOwn(DAILY, game)) throw new Fault('not_found', 404);
  const write =
    shown === true
      ? 'DELETE FROM hidden WHERE game=?'
      : 'INSERT INTO hidden (game) VALUES (?) ON CONFLICT DO NOTHING';
  await db.batch([
    db.prepare(write).bind(game),
    ...noted(db, shown === true ? 'show' : 'hide', game, now),
  ]);
}

/** Ends a report, and removes the scores it is about where it is `remove`d. */
export async function settle(db: D1Database, id: unknown, { remove }: Sent, now: number) {
  const report = await db
    .prepare('SELECT id, kind, player, detail AS game FROM reports WHERE id=?')
    .bind(Number(id))
    .first<{ id: number; kind: Report['kind']; player: number; game: string }>();
  if (!report) return;
  const end = db.prepare('DELETE FROM reports WHERE id=?').bind(report.id);
  if (report.kind !== 'scores' || remove !== true) return void (await end.run());
  const { player, game } = report;
  const each = (statement: string) => db.prepare(statement).bind(player, game);
  await db.batch([
    // Out of the overall score first, while there is something to say how much.
    ...['scores', 'moved'].flatMap((table) => [
      each(
        `UPDATE ${table} SET points=${table}.points-gone.share, share=${table}.share-gone.share
         FROM (SELECT * FROM ${table} WHERE player=?1 AND game=?2) gone
         WHERE ${table}.player=?1 AND ${table}.game='${OVERALL}' AND ${table}.period=gone.period
           ${table === 'moved' ? 'AND moved.dsp IS gone.dsp' : ''}`,
      ),
      each(
        `DELETE FROM ${table} WHERE player=?1 AND (game=?2 OR (game='${OVERALL}' AND points<=0))`,
      ),
    ]),
    each(
      `UPDATE records SET streak=0, best_streak=0, perfect=0, totals='{}'
       WHERE player=?1 AND game=?2`,
    ),
    end,
    ...noted(db, 'remove scores', `${player} ${game}`, now),
  ]);
}

/** Gives a player another username, which ends what was reported about the old one. */
export async function rename(db: D1Database, id: unknown, sent: Sent, now: number) {
  await renamePlayer(db, await ownerOver(db, id), id, sent, now);
  await db.batch([
    db.prepare("DELETE FROM reports WHERE kind='username' AND player=?").bind(Number(id)),
    ...noted(db, 'username', String(id), now),
  ]);
}

/** Makes a link for a player to set a new password with, whoever they are. */
export async function reset(db: D1Database, id: unknown, now: number) {
  const link = await resetLink(db, await ownerOver(db, id), id, now);
  await db.batch(noted(db, 'reset', String(id), now));
  return link;
}

/** Everyone at a DSP. */
export async function playersAt(db: D1Database, id: unknown) {
  const { players: listed } = await players(db, await ownerOf(db, id));
  return { players: listed };
}
