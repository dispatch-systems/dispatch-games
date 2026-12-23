import type { Item, Source } from '../games/daily.ts';
import { DAILY } from '../games/servers.ts';
import { dayAt, daysFrom } from './clock.ts';

/** A day of a daily game: its number, counted from the game's first, and what everyone gets. */
export interface Day {
  number: number;
  data: unknown;
}

/** How many days ahead are drawn, so a list or a draw that fails is noticed before its day. */
const AHEAD = 7;

/** A day never changes once it is drawn, so one read serves a Worker for as long as it runs. */
const known = new Map<string, Day>();

const source = (db: D1Database, game: string): Source => ({
  least: async (count) => {
    const { results } = await db
      .prepare(
        'SELECT item, data, uses FROM lists WHERE game=? AND retired=0 ORDER BY uses, random() LIMIT ?',
      )
      .bind(game, count)
      .all<Item>();
    if (results.length < count) throw new Error(`${game} has nothing left to draw a day from`);
    return results;
  },
  every: async () => {
    const { results } = await db
      .prepare('SELECT item, data, uses FROM lists WHERE game=? AND retired=0')
      .bind(game)
      .all<Item>();
    return results;
  },
});

/** Draws a day that has none. Of two draws at once the first is kept, and only its items count
 * as used. */
async function draw(db: D1Database, game: string, day: string) {
  const { day: drawn, items = [] } = await DAILY[game]!.draw(source(db, game));
  const data = JSON.stringify(drawn);
  await db.batch([
    db
      .prepare(
        `INSERT INTO days (game, day, number, data)
         SELECT ?1, ?2, coalesce(max(number), 0) + 1, ?3 FROM days WHERE game=?1
         ON CONFLICT DO NOTHING`,
      )
      .bind(game, day, data),
    db
      .prepare(
        `UPDATE lists SET uses=uses+1
         WHERE changes()=1 AND game=?1 AND item IN (SELECT value FROM json_each(?2))`,
      )
      .bind(game, JSON.stringify(items)),
  ]);
}

const GAMES = Object.keys(DAILY);
const missing = (day: string) => GAMES.filter((game) => !known.has(`${game} ${day}`));

const unknown = (db: D1Database, day: string) =>
  db
    .prepare(
      'SELECT game, number, data FROM days WHERE game IN (SELECT value FROM json_each(?)) AND day=?',
    )
    .bind(JSON.stringify(missing(day)), day);
/** Reads what this Worker doesn't know yet of a day, if anything. */
export const dayReads = (db: D1Database, day: string) =>
  missing(day).length ? [unknown(db, day)] : [];
function learn(day: string, { results }: D1Result) {
  for (const { game, number, data } of results as { game: string; number: number; data: string }[])
    known.set(`${game} ${day}`, { number, data: JSON.parse(data) as unknown });
}

/** Every daily game's `day`, of which `read` is what `dayReads` found if it asked, drawing any that
 * has none yet. A game that can't have one is left out, and the others go on without it. */
export async function daysOn(
  db: D1Database,
  day: string,
  read?: D1Result,
): Promise<Record<string, Day>> {
  if (read) learn(day, read);
  if (missing(day).length) {
    for (const game of missing(day))
      await draw(db, game, day).catch((failure) => console.error(game, day, failure));
    learn(day, await unknown(db, day).all());
  }
  const drawn = GAMES.flatMap((game) => {
    const given = known.get(`${game} ${day}`);
    return given ? [[game, given] as const] : [];
  });
  return Object.fromEntries(drawn);
}

/** Draws today and the week ahead, in order, so days are numbered as they come. */
export async function drawAhead(db: D1Database, now: number) {
  const today = dayAt(now);
  for (const old of known.keys()) if (old.split(' ')[1]! < today) known.delete(old);
  for (let ahead = 0; ahead <= AHEAD; ahead++) {
    const day = daysFrom(today, ahead);
    await daysOn(db, day, await unknown(db, day).all());
  }
}
