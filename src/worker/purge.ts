import { dayAt, daysFrom } from './clock.ts';

const DAY = 86_400_000;
/** How many days a player's turns and a day's scores are kept. */
const PLAYS = 60;
/** How many days someone removed from a DSP has to move to another. */
const REMOVED = 90;
/** How many days nobody plays at an unverified DSP, or joins it, before its code is free again. */
const IDLE = 30;
/** How long a sign-in lasts unused. */
const SESSIONS = 400;

/** How many turns or scores are forgotten at once. The database does one thing at a time, so whoever is
 * playing waits meanwhile, and it undoes what takes it 30 seconds. */
const SOME = 5000;

/** Forgets what nobody looks back at, once a day. Months, all time and records stay. */
export async function forgetOld(db: D1Database, now: number) {
  const day = (count: number) => daysFrom(dayAt(now), -count);
  /** Has a statement forget some, until none are left. */
  const each = async (sql: string, ...values: unknown[]) => {
    const some = db.prepare(sql).bind(...values);
    while ((await some.run()).meta.changes);
  };
  // Looked up by player here and by day there, so the days and months that stay aren't read.
  await each(
    `DELETE FROM plays WHERE (player, day, game) IN (
       SELECT player, day, game FROM plays
       WHERE player IN (SELECT id FROM players) AND day<? LIMIT ${SOME}
     )`,
    day(PLAYS),
  );
  await each(
    `DELETE FROM scores WHERE (player, period, game) IN (
       SELECT player, period, game FROM scores
       WHERE period IN (SELECT day FROM days WHERE day<?) LIMIT ${SOME}
     )`,
    day(PLAYS),
  );
  // Everything of theirs goes with them.
  await each(
    'DELETE FROM players WHERE id IN (SELECT id FROM players WHERE removed_at<? LIMIT 20)',
    now - REMOVED * DAY,
  );
  await each(
    `DELETE FROM dsps WHERE id IN (
       SELECT id FROM dsps WHERE verified=0 AND created_at<?1
       AND NOT EXISTS (SELECT 1 FROM dispatch_dsps WHERE dsp=dsps.id AND is_on=1) AND NOT EXISTS (
         SELECT 1 FROM players LEFT JOIN plays ON plays.player=players.id AND plays.day>=?2
           LEFT JOIN rounds ON rounds.player=players.id AND rounds.given_at>=?1
         WHERE players.dsp=dsps.id AND
           (plays.day IS NOT NULL OR rounds.given_at IS NOT NULL OR players.created_at>=?1)
       ) LIMIT 5
     )`,
    now - IDLE * DAY,
    day(IDLE),
  );
  await db.batch([
    db.prepare('DELETE FROM moved WHERE period<? AND length(period)=10').bind(day(PLAYS)),
    db.prepare('DELETE FROM sessions WHERE renewed_at<?').bind(now - SESSIONS * DAY),
    db.prepare('DELETE FROM passes WHERE expires_at<?').bind(now),
    db.prepare('DELETE FROM admins WHERE expires_at<?').bind(now),
    db.prepare('DELETE FROM boards WHERE made_at<?').bind(now - DAY),
    db.prepare('DELETE FROM resets WHERE expires_at<?').bind(now),
    db.prepare('DELETE FROM codes WHERE sent_at<?').bind(now - DAY),
    db.prepare('DELETE FROM dispatch_tickets WHERE expires_at<?').bind(now),
    // Whoever may no longer come and has no player left, and DSPs that are gone from Dispatch.
    db.prepare('DELETE FROM dispatch_members WHERE here=0 AND player IS NULL'),
    db
      .prepare('DELETE FROM dispatch_dsps WHERE is_on=0 AND dsp IS NULL AND said_at<?')
      .bind(now - DAY),
  ]);
}
