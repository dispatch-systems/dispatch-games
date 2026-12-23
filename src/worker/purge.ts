import { dayAt, daysFrom } from './clock.ts';

/** How many days a player's turns and a day's leaderboards are kept. */
const KEPT = 60;

/** Forgets the days nobody looks back at. Months, all time and each player's record stay. */
export async function forgetOldDays(db: D1Database, now: number) {
  const oldest = daysFrom(dayAt(now), -KEPT);
  await db.batch([
    db.prepare('DELETE FROM plays WHERE day<?').bind(oldest),
    // A day is longer than a month and `all`, which stay.
    db
      .prepare("DELETE FROM scores WHERE period>'2' AND period<? AND length(period)=10")
      .bind(oldest),
  ]);
}
