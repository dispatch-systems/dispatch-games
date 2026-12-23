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

/** Forgets what nobody looks back at, once a day. Months, all time and records stay. */
export async function forgetOld(db: D1Database, now: number) {
  const day = (count: number) => daysFrom(dayAt(now), -count);
  await db.batch([
    // Looked up by player here and by day there, so the days and months that stay aren't read.
    db
      .prepare('DELETE FROM plays WHERE player IN (SELECT id FROM players) AND day<?')
      .bind(day(PLAYS)),
    db
      .prepare('DELETE FROM scores WHERE period IN (SELECT day FROM days WHERE day<?)')
      .bind(day(PLAYS)),
    db.prepare('DELETE FROM moved WHERE period<? AND length(period)=10').bind(day(PLAYS)),
    db.prepare('DELETE FROM players WHERE removed_at<?').bind(now - REMOVED * DAY),
    db
      .prepare(
        `DELETE FROM dsps WHERE verified=0 AND created_at<?1 AND NOT EXISTS (
           SELECT 1 FROM players LEFT JOIN plays ON plays.player=players.id AND plays.day>=?2
           WHERE players.dsp=dsps.id AND (plays.day IS NOT NULL OR players.created_at>=?1)
         )`,
      )
      .bind(now - IDLE * DAY, day(IDLE)),
    db.prepare('DELETE FROM sessions WHERE renewed_at<?').bind(now - SESSIONS * DAY),
    db.prepare('DELETE FROM passes WHERE expires_at<?').bind(now),
    db.prepare('DELETE FROM admins WHERE expires_at<?').bind(now),
    db.prepare('DELETE FROM boards WHERE made_at<?').bind(now - DAY),
    db.prepare('DELETE FROM resets WHERE expires_at<?').bind(now),
    db.prepare('DELETE FROM codes WHERE sent_at<?').bind(now - DAY),
  ]);
}
