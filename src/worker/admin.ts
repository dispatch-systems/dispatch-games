import type { AdminDsp, Dsp, Overview, Player, Report, Unlinked } from '../api.ts';
import type { Sent } from '../games/daily.ts';
import { ANYTIME, DAILY, isGame } from '../games/servers.ts';
import { checkShortCode, coded } from './accounts.ts';
import { dayAt } from './clock.ts';
import * as dispatch from './dispatch.ts';
import { Fault } from './fault.ts';
import * as names from './names.ts';
import { players, renamePlayer, resetLink } from './players.ts';
import { cookie, held } from './session.ts';
import { OVERALL } from './team.ts';
import { digest, token } from './tokens.ts';

const HOUR = 60 * 60_000;
/** How long the platform owner stays signed in, by a link and from Dispatch, which signs them in
 * again whenever they come. */
const LASTS = { link: 12 * HOUR, dispatch: HOUR };
/** How many players a DSP has before it is put up to be verified. */
const ENOUGH = 3;
const COOKIE = '__Host-admin';

/** Ends the browser's own copy. */
export const NO_COOKIE = cookie(COOKIE, '', 0);

/** The cookie that keeps the platform owner signed in, and what writes it down, if the statement
 * before that in its batch changed something. */
export async function sessionFor(db: D1Database, by: keyof typeof LASTS, now: number) {
  const value = token();
  const write = db
    .prepare(
      "INSERT INTO admins (token, kind, expires_at) SELECT ?, 'session', ? WHERE changes()=1",
    )
    .bind(await digest(value), now + LASTS[by]);
  return { cookie: cookie(COOKIE, value, LASTS[by] / 1000), write };
}

/** Signs the platform owner in by a link that works once, which only their own tools make. */
export async function open(db: D1Database, sent: Sent, now: number) {
  const { cookie, write } = await sessionFor(db, 'link', now);
  const [opened] = await db.batch([
    db
      .prepare("DELETE FROM admins WHERE token=? AND kind='opening' AND expires_at>?")
      .bind(await digest(String(sent.token)), now),
    write,
  ]);
  if (!opened!.meta.changes) throw new Fault('not_admin', 401);
  return cookie;
}

/** Refuses anyone but the platform owner. */
export async function only(db: D1Database, request: Request, now: number) {
  const row = await db
    .prepare("SELECT 1 FROM admins WHERE token=? AND kind='session' AND expires_at>?")
    .bind(await digest(held(request, COOKIE) ?? ''), now)
    .first();
  if (!row) throw new Fault('not_admin', 401);
}

/** A DSP as its owner has it, for what the platform owner does as they would. */
async function ownerOf(db: D1Database, dsp: unknown): Promise<Player> {
  const row = await db
    .prepare(
      `SELECT id, code, name, station, verified,
         EXISTS (SELECT 1 FROM dispatch_dsps WHERE dsp=dsps.id AND is_on=1) AS linked
       FROM dsps WHERE id=?`,
    )
    .bind(Number(dsp))
    .first<
      Omit<Player['dsp'], 'verified' | 'linked' | 'invite'> & Record<'verified' | 'linked', number>
    >();
  if (!row) throw new Fault('no_dsp', 404);
  const nobody = { id: 0, username: '', first: '', last: '', removed: false } as const;
  const at = { ...row, verified: !!row.verified, linked: !!row.linked, invite: null };
  return { ...nobody, role: 'owner', hasPassword: false, home: null, dsp: at };
}

/** The DSP a player is at, as `ownerOf` has it. */
async function ownerOver(db: D1Database, player: unknown) {
  const row = await db
    .prepare('SELECT dsp FROM players WHERE id=?')
    .bind(Number(player))
    .first<{ dsp: number }>();
  if (!row) throw new Fault('gone', 404);
  return ownerOf(db, row.dsp);
}

/** Everything the platform owner looks after. */
export async function overview(db: D1Database, now: number): Promise<Overview> {
  const [dsps, hidden, played, left, reports, unlinked] = await db.batch([
    db.prepare(
      `SELECT dsps.id, code, name, station, verified, declined_at AS declined, wanted,
           EXISTS (SELECT 1 FROM dispatch_dsps WHERE dsp=dsps.id AND is_on=1) AS linked,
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
         player.id AS player, player.username, record.perfect AS days, report.points,
         report.seconds
       FROM reports report LEFT JOIN players player ON player.id=report.player
       JOIN dsps ON dsps.id=coalesce(player.dsp, report.dsp)
       LEFT JOIN records record ON record.player=player.id AND record.game=report.detail
       ORDER BY report.created_at, report.id`,
    ),
    // Where the one that has its short code is linked too, Dispatch is about to say otherwise.
    db.prepare(
      `SELECT told.id, told.code, told.name, told.station, told.dsp IS NOT NULL AS linked
       FROM dispatch_dsps told JOIN dsps holder ON holder.code=told.code
         AND holder.id IS NOT told.dsp
       WHERE told.is_on=1
         AND NOT EXISTS (SELECT 1 FROM dispatch_dsps WHERE dsp=holder.id AND is_on=1)
       ORDER BY told.code`,
    ),
  ]);
  type Counted = { game: string; count: number }[];
  const counted = (found: D1Result, game: string) =>
    (found.results as Counted).find((each) => each.game === game)?.count ?? 0;
  const off = (hidden!.results as { game: string }[]).map(({ game }) => game);
  return {
    dsps: (dsps!.results as unknown as DspRow[]).map(
      ({ declined, wanted, verified, linked, ...dsp }) => ({
        ...dsp,
        verified: !!verified,
        linked: !!linked,
        waiting: !verified && declined === null && dsp.players >= ENOUGH,
        wanted: wanted ? (JSON.parse(wanted) as Dsp) : null,
      }),
    ),
    unlinked: (unlinked!.results as unknown as UnlinkedRow[]).map((dsp) => ({
      ...dsp,
      linked: !!dsp.linked,
    })),
    games: Object.keys({ ...DAILY, ...ANYTIME }).map((game) => ({
      game,
      shown: !off.includes(game),
      played: counted(played!, game),
      left: DAILY[game]?.once ? counted(left!, game) : null,
    })),
    reports: (reports!.results as unknown as ReportRow[]).map(({ dsp, code, name, ...report }) => ({
      ...report,
      dsp: { id: dsp, code, name },
    })),
  };
}
type DspRow = Omit<AdminDsp, 'verified' | 'linked' | 'waiting' | 'wanted'> & {
  verified: number;
  linked: number;
  declined: number | null;
  wanted: string | null;
};
type UnlinkedRow = Omit<Unlinked, 'linked'> & { linked: number };
type ReportRow = Omit<Report, 'dsp'> & { dsp: number; code: string; name: string };

/** Only where the statement before it in the batch changed something. */
const IF_DONE = 'WHERE changes()>0';
/** Writes down what was done. */
const noted = (db: D1Database, action: string, subject: string, now: number, where = '') =>
  db
    .prepare(`INSERT INTO admin_log (action, subject, created_at) SELECT ?, ?, ? ${where}`)
    .bind(action, subject, now);
/** Has the boards made again, for what changes on them. */
const ended = (db: D1Database, where = '') => db.prepare(`DELETE FROM boards ${where}`);

/** What a DSP was called, or asked to be, where the platform owner read it. Its owner may have
 * changed that since, and an answer is to what was read alone. */
function called({ seen }: Sent) {
  const { code, name, station } = (seen ?? {}) as Partial<Dsp>;
  return [code, name, station].map(String);
}

/** Puts a DSP on the boards other DSPs see, or keeps it off them. */
export async function verify(db: D1Database, id: unknown, sent: Sent, now: number) {
  const verified = sent.verified === true;
  const { dsp } = await ownerOf(db, id);
  const [done] = await db.batch([
    db
      .prepare(
        `UPDATE dsps SET verified=?, declined_at=?, wanted=NULL
         WHERE id=? AND (code, name, station)=(?, ?, ?)`,
      )
      .bind(Number(verified), verified ? null : now, dsp.id, ...called(sent)),
    noted(db, verified ? 'verify' : 'unverify', dsp.code, now, IF_DONE),
    ended(db, IF_DONE),
  ]);
  if (!done!.meta.changes) throw new Fault('changed', 409);
}

/** Lets a verified DSP be called what it asked to be, or not. */
export async function answerWanted(db: D1Database, id: unknown, sent: Sent, now: number) {
  const approved = sent.approved === true;
  const { dsp } = await ownerOf(db, id);
  const [code = ''] = called(sent);
  if (approved && code !== dsp.code) await checkShortCode(db, code, dsp.id);
  const wanted = `wanted->>'code', wanted->>'name', wanted->>'station'`;
  const change = approved ? `(code, name, station, wanted)=(${wanted}, NULL)` : 'wanted=NULL';
  const [done] = await coded(
    db.batch([
      db
        .prepare(`UPDATE dsps SET ${change} WHERE id=? AND (${wanted})=(?, ?, ?)`)
        .bind(dsp.id, ...called(sent)),
      noted(db, approved ? 'approve' : 'refuse', dsp.code, now, IF_DONE),
      ...(approved ? [ended(db, IF_DONE)] : []),
    ]),
  );
  if (!done!.meta.changes) throw new Fault('changed', 409);
}

/** Gives a DSP another short code, as when its own is someone else's. */
export async function recode(db: D1Database, id: unknown, sent: Sent, now: number) {
  const { dsp } = await ownerOf(db, id);
  if (dsp.linked) throw new Fault('changed', 409);
  const code = names.code(sent);
  if (code !== dsp.code) await checkShortCode(db, code, dsp.id);
  const [renamed] = await coded(
    db.batch([
      db
        .prepare(
          `UPDATE dsps SET code=?1 WHERE id=?2
           AND NOT EXISTS (SELECT 1 FROM dispatch_dsps WHERE dsp=?2 AND is_on=1)`,
        )
        .bind(code, dsp.id),
      noted(db, 'code', `${dsp.code} ${code}`, now, IF_DONE),
      ended(db, IF_DONE),
    ]),
  );
  if (!renamed!.meta.changes) throw new Fault('changed', 409);
}

/** Links a DSP on Dispatch to the one here that has its short code, or has that one go by another
 * and leave it the code. `sent.seen` is the code it had where the platform owner read that. */
export async function link(db: D1Database, id: string, sent: Sent, now: number) {
  const code = String(sent.seen);
  const holder = await db
    .prepare(
      `SELECT holder.id FROM dispatch_dsps told JOIN dsps holder ON holder.code=told.code
       WHERE told.id=?1 AND told.code=?2 AND told.is_on=1 AND NOT EXISTS (
         SELECT 1 FROM dispatch_dsps WHERE dsp=holder.id AND is_on=1
       )`,
    )
    .bind(id, code)
    .first<{ id: number }>();
  if (!holder) throw new Fault('changed', 409);
  const isLink = sent.link === true;
  // Still so as each is written, or another's link or short code may be ended for nothing.
  const still = `EXISTS (
    SELECT 1 FROM dispatch_dsps told JOIN dsps holder ON holder.code=told.code
    WHERE told.id=?2 AND told.code=?3 AND told.is_on=1 AND holder.id=?1
      ${isLink ? 'AND told.dsp IS NULL' : ''}
      AND NOT EXISTS (SELECT 1 FROM dispatch_dsps WHERE dsp=?1 AND is_on=1)
  )`;
  const each = (write: string, ...more: string[]) =>
    db.prepare(`${write} AND ${still}`).bind(holder.id, id, code, ...more);
  if (isLink) {
    const answers = await db.batch([
      // It may have been another's there, which is off.
      each(`DELETE FROM dispatch_members
        WHERE dsp=(SELECT id FROM dispatch_dsps WHERE dsp=?1 AND is_on=0)`),
      each('UPDATE dispatch_dsps SET dsp=NULL WHERE dsp=?1 AND is_on=0'),
      each('UPDATE dispatch_dsps SET dsp=?1 WHERE id=?2'),
      db
        .prepare('UPDATE dsps SET verified=1, declined_at=NULL WHERE id=? AND changes()=1')
        .bind(holder.id),
      noted(db, 'link', code, now, IF_DONE),
      ended(db, IF_DONE),
    ]);
    if (!answers[2]!.meta.changes) throw new Fault('changed', 409);
  } else {
    const [renamed] = await db.batch([
      each('UPDATE dsps SET code=?4 WHERE id=?1', await dispatch.codeLike(db, code)),
      noted(db, 'new', code, now, IF_DONE),
      ended(db, IF_DONE),
    ]);
    if (!renamed!.meta.changes) throw new Fault('changed', 409);
  }
  await dispatch.settle(db, id, now);
}

/** Shows a game, or hides it. */
export async function show(db: D1Database, game: string, { shown }: Sent, now: number) {
  if (!isGame(game)) throw new Fault('not_found', 404);
  const write =
    shown === true
      ? 'DELETE FROM hidden WHERE game=?'
      : 'INSERT INTO hidden (game) VALUES (?) ON CONFLICT DO NOTHING';
  await db.batch([
    db.prepare(write).bind(game),
    noted(db, shown === true ? 'show' : 'hide', game, now),
    ended(db),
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
  const scores = Object.hasOwn(ANYTIME, game)
    ? [each('DELETE FROM scores WHERE player=?1 AND game=?2')]
    : ['scores', 'moved'].flatMap((table) => [
        // Out of the overall score first, while there is something to say how much.
        each(
          `UPDATE ${table} SET points=${table}.points-gone.share, share=${table}.share-gone.share
           FROM (SELECT * FROM ${table} WHERE player=?1 AND game=?2) gone
           WHERE ${table}.player=?1 AND ${table}.game='${OVERALL}' AND ${table}.period=gone.period
             ${table === 'moved' ? 'AND moved.dsp=gone.dsp' : ''}`,
        ),
        each(
          `DELETE FROM ${table} WHERE player=?1 AND (game=?2 OR (game='${OVERALL}' AND points<=0))`,
        ),
      ]);
  await db.batch([
    ...scores,
    each(
      `UPDATE records SET streak=0, best_streak=0, perfect=0, totals='{}'
       WHERE player=?1 AND game=?2`,
    ),
    end,
    noted(db, 'remove scores', `${player} ${game}`, now),
    ended(db),
  ]);
}

/** Gives a player another username, which ends what was reported about the old one. */
export async function rename(db: D1Database, id: unknown, sent: Sent, now: number) {
  await renamePlayer(db, await ownerOver(db, id), id, sent, now);
  await db.batch([
    db.prepare("DELETE FROM reports WHERE kind='username' AND player=?").bind(Number(id)),
    noted(db, 'username', String(id), now),
    ended(db),
  ]);
}

/** Makes a link for a player to set a new password with, whoever they are. */
export async function reset(db: D1Database, id: unknown, now: number) {
  const link = await resetLink(db, await ownerOver(db, id), id, now);
  await noted(db, 'reset', String(id), now).run();
  return link;
}

/** Everyone at a DSP. */
export async function playersAt(db: D1Database, id: unknown) {
  const { players: listed } = await players(db, await ownerOf(db, id));
  return { players: listed };
}
