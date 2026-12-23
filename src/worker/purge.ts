import { dayAt, daysFrom } from './clock.ts';

const DAY = 86_400_000;
/** How many days a player's turns and a day's scores are kept. */
const PLAYS = 60;
/** How many days someone removed from a DSP has to move to another. */
const REMOVED = 90;
/** How many days nobody plays at an unverified DSP before its code is free again. */
const IDLE = 30;
/** How long a sign-in lasts unused. */
const SESSIONS = 400;

/** Forgets what nobody looks back at, once a day. Months, all time and records stay. */
export async function forgetOld(db: D1Database, now: number) {
  const day = (count: number) => daysFrom(dayAt(now), -count);
  await db.batch([
    db.prepare('DELETE FROM plays WHERE day<?').bind(day(PLAYS)),
    // A day is longer than a month and `all`, which stay.
    db
      .prepare("DELETE FROM scores WHERE period>'2' AND period<? AND length(period)=10")
      .bind(day(PLAYS)),
    db.prepare('DELETE FROM moved WHERE period<? AND length(period)=10').bind(day(PLAYS)),
    db.prepare('DELETE FROM players WHERE removed_at<?').bind(now - REMOVED * DAY),
    db
      .prepare(
        `DELETE FROM dsps WHERE verified=0 AND created_at<? AND id NOT IN (
           SELECT dsp FROM players JOIN plays ON plays.player=players.id WHERE plays.day>=?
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
