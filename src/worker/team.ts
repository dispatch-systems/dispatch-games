import type { Row } from '../api.ts';
import type { Who } from './session.ts';

/** Every daily game's points together. */
export const OVERALL = 'overall';

/** Everyone at a player's DSP who scored in a period, by their first name and last initial
 * where they gave one. */
export const team = (db: D1Database, who: Who, period: string, game: string) =>
  db
    .prepare(
      `SELECT rank() OVER (ORDER BY scores.points DESC) AS rank,
         iif(first_name='', username, trim(first_name || ' ' || iif(last_name='', '', substr(last_name, 1, 1) || '.'))) AS name,
         iif(first_name='', '', username) AS sub,
         scores.points, mate.id=${who.id} AS me
       FROM players mate CROSS JOIN scores ON scores.player=mate.id AND scores.period=?2 AND scores.game=?3
       WHERE mate.dsp=${who.dsp} AND mate.removed_at IS NULL
       ORDER BY rank, name, sub`,
    )
    .bind(who.key, period, game);

/** What a leaderboard's query found. The database has no true or false of its own. */
export const rows = (found: D1Result): Row[] =>
  (found.results as (Omit<Row, 'me'> & { me: 0 | 1 })[]).map((row) => ({ ...row, me: !!row.me }));
