import type { Player } from './session.ts';

/** Every daily game's points together. */
export const OVERALL = 'overall';

/** Someone on a leaderboard. */
export interface Row {
  /** Those level on points share it. */
  rank: number;
  name: string;
  /** What goes under it: a username, or a DSP's short code. */
  sub: string;
  points: number;
  me: boolean;
}

/** Everyone at the player's DSP who scored in a period, by their first name and last initial
 * where they gave one. */
export const team = (db: D1Database, { id, dsp }: Player, period: string, game: string) =>
  db
    .prepare(
      `SELECT rank() OVER (ORDER BY scores.points DESC) AS rank,
         iif(first_name='', username, trim(first_name || ' ' || iif(last_name='', '', substr(last_name, 1, 1) || '.'))) AS name,
         iif(first_name='', '', username) AS sub,
         scores.points, mate.id=?1 AS me
       FROM players mate CROSS JOIN scores ON scores.player=mate.id AND scores.period=?3 AND scores.game=?4
       WHERE mate.dsp=?2 AND mate.removed_at IS NULL
       ORDER BY rank, name, sub`,
    )
    .bind(id, dsp.id, period, game);

/** What a leaderboard's query found. The database has no true or false of its own. */
export const rows = (found: D1Result): Row[] =>
  (found.results as (Omit<Row, 'me'> & { me: 0 | 1 })[]).map((row) => ({ ...row, me: !!row.me }));
