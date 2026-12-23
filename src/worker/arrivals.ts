import type { Arrival } from '../api.ts';
import type { Sent } from '../games/daily.ts';
import { admit, doubt, free, named, roomAt, whose } from './accounts.ts';
import { sessionFor } from './admin.ts';
import { asTold } from './dispatch.ts';
import { Fault } from './fault.ts';
import * as names from './names.ts';
import { none } from './passwords.ts';
import type { Known } from './session.ts';
import { passed, passFor, ticketOf, type Member } from './signed.ts';

/** A member, their DSP here, and who they are at it where they have come before. */
interface Found {
  dsp: number;
  code: string;
  name: string;
  station: string;
  here: 0 | 1 | null;
  first: string;
  last: string;
  arrived_at: number;
  id: number | null;
  password: string;
}
const find = (db: D1Database, { dsp, member }: Member) =>
  db
    .prepare(
      `SELECT dsps.id AS dsp, dsps.code, dsps.name, dsps.station, member.here, member.first,
         member.last, member.arrived_at, player.id, player.password
       FROM dispatch_dsps told JOIN dsps ON dsps.id=told.dsp
       LEFT JOIN dispatch_members member ON member.dsp=told.id AND member.member=?2
       LEFT JOIN players player ON player.id=member.player AND player.dsp=told.dsp
       WHERE told.id=?1 AND told.is_on=1`,
    )
    .bind(dsp, member);

/** Someone Dispatch says may be here. It has told of everyone it gives a ticket, and one it has since
 * taken off is kept out though their ticket or pass hasn't ended. */
function allowed(row: Found | undefined | null) {
  if (!row) throw new Fault('dsp_waiting', 409);
  if (!row.here) throw new Fault('ticket_ended', 422);
  return row;
}

/** What a ticket gives: a member who is known here, one who is new, or the platform owner's cookie. */
export type Entered = { known: Known } | { arrival: Arrival } | { cookie: string };

export async function enter(
  db: D1Database,
  secret: string,
  sent: Sent,
  now: number,
): Promise<Entered> {
  const ticket = ticketOf(secret, sent.ticket, now);
  // Of two that use one at once, one does.
  const spend = db
    .prepare('INSERT INTO dispatch_tickets (id, expires_at) VALUES (?, ?) ON CONFLICT DO NOTHING')
    .bind(ticket.id, ticket.until);
  if (!ticket.who) {
    const { cookie, write } = await sessionFor(db, 'dispatch', now);
    const [spent] = await db.batch([spend, write]);
    if (!spent!.meta.changes) throw new Fault('ticket_ended', 422);
    return { cookie };
  }
  const [spent, found] = await db.batch([spend, find(db, ticket.who)]);
  if (!spent!.meta.changes) throw new Fault('ticket_ended', 422);
  const row = allowed(found!.results[0] as Found | undefined);
  const { dsp, code, name, station, id, password } = row;
  if (id !== null) return { known: { id, password } };
  const [username, others] = await Promise.all([
    free(db, dsp, names.usernameFrom(row.first, row.last)),
    db
      .prepare(`SELECT 1 FROM players player WHERE dsp=? AND ${CONNECTS} LIMIT 1`)
      .bind(dsp)
      .first(),
  ]);
  const pass = passFor(secret, ticket.who, now);
  return { arrival: { pass, dsp: { code, name, station }, username, connects: !!others } };
}

/** An account a member may say is theirs: they can prove it, and it is no other member's. */
const CONNECTS = `player.removed_at IS NULL AND instr(player.password, '.')>0
  AND NOT EXISTS (SELECT 1 FROM dispatch_members WHERE dispatch_members.player=player.id)`;

/** The member a pass is of, while it may still be used: once they have a player it is spent. */
async function arriving(db: D1Database, secret: string, sent: Sent, now: number) {
  const { at, ...who } = passed(secret, sent.pass, now);
  const row = allowed(await find(db, who).first<Found>());
  if (row.id !== null || row.arrived_at >= at) throw new Fault('ticket_ended', 422);
  return { row, who };
}

/** Holds for one alone of a member's browsers, where two are new at once: ?1 is their DSP on Dispatch,
 * ?2 who they are there, and ?3 the DSP here, which may be off by now. */
const STILL_NEW = `member.dsp=?1 AND member.member=?2 AND member.here=1
  AND NOT EXISTS (SELECT 1 FROM players WHERE players.id=member.player AND players.dsp=?3)
  AND EXISTS (SELECT 1 FROM dispatch_dsps WHERE id=?1 AND dsp=?3 AND is_on=1)`;

/** Gives a member who has a player now what they had in Dispatch's own games, once. Someone who has
 * played here already has the scores of both, and the longer record of each game. */
function moved(db: D1Database, { dsp, member }: Member) {
  const each = (write: string) => db.prepare(write).bind(dsp, member);
  const theirs = (what: 'records' | 'scores') => `FROM moves
    JOIN dispatch_members member ON member.dsp=moves.dsp AND member.member=moves.member
    JOIN json_each(moves.data, '$.${what}') one
    WHERE moves.dsp=?1 AND moves.member=?2 AND member.player IS NOT NULL`;
  return [
    each(
      `INSERT INTO records (player, game, played, streak, best_streak, finished, totals, perfect)
       SELECT member.player, one.value->>'game', one.value->>'played', one.value->>'streak',
         one.value->>'best_streak', one.value->>'finished', one.value->'totals',
         one.value->>'perfect' ${theirs('records')}
       ON CONFLICT DO UPDATE SET (played, streak, best_streak, finished, totals, perfect)
         =(excluded.played, excluded.streak, excluded.best_streak, excluded.finished,
           excluded.totals, excluded.perfect)
       WHERE excluded.played>played`,
    ),
    each(
      `INSERT INTO scores (player, period, game, points, share)
       SELECT member.player, one.value->>'period', one.value->>'game', one.value->>'points',
         one.value->>'share' ${theirs('scores')}
       ON CONFLICT DO UPDATE SET points=points+excluded.points, share=share+excluded.share`,
    ),
    each(
      `DELETE FROM moves WHERE dsp=?1 AND member=?2 AND EXISTS (
         SELECT 1 FROM dispatch_members WHERE dsp=?1 AND member=?2 AND player IS NOT NULL
       )`,
    ),
  ];
}

/** Makes a player of someone new, with no password. */
export async function join(
  db: D1Database,
  secret: string,
  sent: Sent,
  now: number,
): Promise<Known> {
  const { row, who } = await arriving(db, secret, sent, now);
  const username = names.username(sent);
  await admit(db, row.dsp, username);
  const password = none();
  const [made] = await named(db, row.dsp, username, () =>
    db.batch<{ id: number }>([
      db
        .prepare(
          `INSERT INTO players (dsp, username, password, created_at)
           SELECT ?3, ?4, ?5, ?6 FROM dispatch_members member
           WHERE ${STILL_NEW} AND ${roomAt('?3')} RETURNING id`,
        )
        .bind(who.dsp, who.member, row.dsp, username, password, now),
      db
        .prepare(
          `UPDATE dispatch_members SET arrived_at=?5,
             player=(SELECT id FROM players WHERE dsp=?3 AND username=?4)
           WHERE dsp=?1 AND member=?2 AND changes()=1`,
        )
        .bind(who.dsp, who.member, row.dsp, username, now),
      ...asTold(db, who.dsp, [who.member], [who.member]),
      ...moved(db, who),
    ]),
  );
  const player = made!.results[0];
  if (!player) {
    await arriving(db, secret, sent, now);
    throw new Fault('dsp_full', 409);
  }
  await doubt(db, player.id, username, now);
  return { id: player.id, password };
}

/** Has the account someone new says is theirs be theirs. */
export async function connect(
  db: D1Database,
  secret: string,
  sent: Sent,
  now: number,
): Promise<Known> {
  const { row, who } = await arriving(db, secret, sent, now);
  const known = await whose(db, { ...sent, code: row.code }, now);
  const [taken] = await db.batch([
    db
      .prepare(
        `UPDATE dispatch_members AS member SET player=?4, arrived_at=?5
         WHERE ${STILL_NEW} AND EXISTS (
           SELECT 1 FROM players player
           WHERE player.id=?4 AND player.dsp=?3 AND player.password=?6 AND ${CONNECTS}
         )`,
      )
      .bind(who.dsp, who.member, row.dsp, known.id, now, known.password),
    ...asTold(db, who.dsp, [who.member], [who.member]),
    ...moved(db, who),
  ]);
  if (!taken!.meta.changes) {
    await arriving(db, secret, sent, now);
    throw new Fault('not_yours', 409);
  }
  return known;
}
