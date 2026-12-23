import type { Sent } from '../games/daily.ts';
import { DAILY } from '../games/servers.ts';
import { places, type Places } from './boards.ts';
import { dayAt, daysFrom, endOf, periodsOf } from './clock.ts';
import { daysOn, type Day } from './days.ts';
import { Fault } from './fault.ts';
import type { Player } from './session.ts';
import { OVERALL, rows, team, type Row } from './team.ts';

/** How a finished day went. */
export interface Result {
  points: number;
  /** `points` out of 100, as Overall counts them. */
  share: number;
  /** Their place that day in their own DSP, unless their scores were removed since. */
  rank: number | null;
  /** The same among other DSPs' players, for a verified one's. */
  places: Places | null;
}

/** A player's record in a game, over every day they have played. */
export interface Standing {
  played: number;
  streak: number;
  bestStreak: number;
  points: number;
  /** What else the game counts. */
  totals: Record<string, number>;
}

/** A player's day of one game, with what the game itself shows of it. */
export interface Board {
  day: string;
  number: number;
  /** When the day ends, in Unix milliseconds. */
  resetsAt: number;
  /** In percent: 0 before their first turn, and 100 once their day is over. */
  progress: number;
  result: Result | null;
  record: Standing;
}

/** How many days in a row of the highest score there is are looked at. */
const PERFECT = 3;

const shareOf = (game: string, points: number) => Math.round((100 * points) / DAILY[game]!.most);
const list = (values: unknown) => JSON.stringify(values);

interface Kept {
  game: string;
  played: number;
  streak: number;
  best_streak: number;
  finished: string;
  totals: string;
  points: number | null;
  rank: number | null;
}

/** The player's record in each of `games`, and their place on `day` where they have one. */
const records = (db: D1Database, { id, dsp }: Player, day: string, games: string[]) =>
  db
    .prepare(
      `SELECT record.*, total.points, (
         SELECT 1 + count(better.player) FROM scores mine
         LEFT JOIN players mate ON mate.dsp=?3 AND mate.removed_at IS NULL
         LEFT JOIN scores better ON better.player=mate.id AND better.period=?2
           AND better.game=mine.game AND better.points>mine.points
         WHERE mine.player=?1 AND mine.period=?2 AND mine.game=record.game
         GROUP BY mine.player
       ) AS rank
       FROM records record
       LEFT JOIN scores total ON total.player=?1 AND total.period='all' AND total.game=record.game
       WHERE record.player=?1 AND record.game IN (SELECT value FROM json_each(?4))`,
    )
    .bind(id, day, dsp.id, list(games));

/** What `board` is of: a game's day, and a player's play and record. */
interface Shown {
  game: string;
  day: string;
  given: Day;
  play: unknown;
  kept?: Kept;
  places?: Places;
}

function board({ game, day, given, play, kept, places }: Shown): Board {
  const rules = DAILY[game]!;
  const points = rules.points(play, given.data);
  const part = Math.floor(100 * rules.progress(play));
  return {
    ...rules.view(play, given.data),
    day,
    number: given.number,
    resetsAt: endOf(day),
    // A day begun shows that it is, as Vault's does with only a hint taken.
    progress: points !== null ? 100 : rules.turn(play) ? Math.min(99, Math.max(1, part)) : 0,
    result:
      points === null
        ? null
        : {
            points,
            share: shareOf(game, points),
            rank: kept?.rank ?? null,
            places: places ?? null,
          },
    record: {
      played: kept?.played ?? 0,
      // A day missed ends a streak, and today may still be played.
      streak: kept && kept.finished >= daysFrom(day, -1) ? kept.streak : 0,
      bestStreak: kept?.best_streak ?? 0,
      points: kept?.points ?? 0,
      totals: JSON.parse(kept?.totals ?? '{}') as Record<string, number>,
    },
  };
}

/** The player's day so far in every daily game, and how their DSP's is going. */
export async function today(db: D1Database, player: Player, now: number) {
  const day = dayAt(now);
  const [days, [plays, kept, mates, hidden]] = await Promise.all([
    daysOn(db, day),
    db.batch([
      db
        .prepare('SELECT game, play, points FROM plays WHERE player=? AND day=?')
        .bind(player.id, day),
      records(db, player, day, Object.keys(DAILY)),
      team(db, player, day, OVERALL),
      db.prepare('SELECT game FROM hidden'),
    ]),
  ]);
  const saved = plays!.results as { game: string; play: string; points: number | null }[];
  const off = (hidden!.results as { game: string }[]).map(({ game }) => game);
  // One whose scores were removed since has no place in its DSP either.
  const ranks = (kept!.results as Kept[]).filter(({ rank }) => rank !== null);
  const finished = saved.flatMap(({ game, points }) =>
    points !== null && ranks.some((each) => each.game === game) ? [{ game, points }] : [],
  );
  const placed = await places(db, player, day, finished, now);
  const boards = Object.entries(days)
    .filter(([game]) => !off.includes(game))
    .map(([game, given]) => {
      const found = saved.find((each) => each.game === game);
      const play: unknown = found ? JSON.parse(found.play) : DAILY[game]!.start;
      const record = (kept!.results as Kept[]).find((each) => each.game === game);
      return [game, board({ game, day, given, play, kept: record, places: placed[game] })];
    });
  return {
    games: Object.fromEntries(boards) as Record<string, Board>,
    team: rows(mates!),
  };
}

/** A move on the board the player sees: `sent.day`, and `sent.turn`, how many turns it shows.
 * Refused, costing nothing, when the rules don't allow it or the board is behind the day as kept:
 * yesterday's, or one that another tab or a lost answer has moved on. */
export async function move(
  db: D1Database,
  player: Player,
  { game, name }: { game: string; name: string },
  sent: Sent,
  now: number,
): Promise<{ board: Board; team?: Row[] }> {
  const rules = DAILY[game]!;
  const day = dayAt(now);
  const [days, [plays, kept, hidden]] = await Promise.all([
    daysOn(db, day),
    db.batch([
      db
        .prepare('SELECT play, stamp FROM plays WHERE player=? AND day=? AND game=?')
        .bind(player.id, day, game),
      db.prepare('SELECT totals FROM records WHERE player=? AND game=?').bind(player.id, game),
      db.prepare('SELECT game FROM hidden WHERE game=?').bind(game),
    ]),
  ]);
  const given = days[game];
  if (!given || hidden!.results.length) throw new Fault('no_game_today', 503);
  const row = plays!.results[0] as { play: string; stamp: number } | undefined;
  const before: unknown = row ? JSON.parse(row.play) : rules.start;
  const over = rules.points(before, given.data) !== null;
  if (sent.day !== day || sent.turn !== rules.turn(before) || (over && !rules.late?.includes(name)))
    throw new Fault('moved', 409);

  const after = rules.moves[name]!(before, sent, given.data);
  const points = rules.points(after, given.data);
  const stamp = crypto.getRandomValues(new Uint32Array(1))[0]!;
  const key = [player.id, day, game, stamp] as const;
  // What follows from the move is written only if the move was: the stamp says it is this one.
  const made = 'EXISTS (SELECT 1 FROM plays WHERE player=?1 AND day=?2 AND game=?3 AND stamp=?4)';
  // The platform owner may have hidden the game since it was read.
  const open = 'NOT EXISTS (SELECT 1 FROM hidden WHERE game=?3)';
  const writes = row
    ? [
        db
          .prepare(
            `UPDATE plays SET play=?5, points=?6, stamp=?4
             WHERE player=?1 AND day=?2 AND game=?3 AND stamp=?7 AND ${open}`,
          )
          .bind(...key, list(after), points, row.stamp),
      ]
    : [
        db
          .prepare(
            `INSERT INTO plays (player, day, game, stamp, play, points)
             SELECT ?1, ?2, ?3, ?4, ?5, ?6 WHERE ${open} ON CONFLICT DO NOTHING`,
          )
          .bind(...key, list(after), points),
        db
          .prepare(
            `INSERT INTO records (player, game, played) SELECT ?1, ?3, 1 WHERE ${made}
             ON CONFLICT DO UPDATE SET played=played+1`,
          )
          .bind(...key),
      ];
  const finished = points !== null && !over;
  if (finished) {
    const soFar = (kept!.results[0] as { totals: string } | undefined)?.totals ?? '{}';
    const totals = JSON.parse(soFar) as Record<string, number>;
    const share = shareOf(game, points);
    const scores = periodsOf(day).flatMap((period) => [
      { period, game, points, share },
      { period, game: OVERALL, points: share, share },
    ]);
    writes.push(
      // Every value is read as it was before: a streak is a day longer when the day before
      // counted, and starts again otherwise. A finish sent at midnight that arrives after the
      // next day's leaves that one's as it is.
      db
        .prepare(
          `UPDATE records SET finished=?2, totals=?6,
             streak=iif(finished=?5, streak+1, 1),
             best_streak=max(best_streak, iif(finished=?5, streak+1, 1)),
             perfect=iif(?7, iif(finished=?5, perfect+1, 1), 0)
           WHERE player=?1 AND game=?3 AND finished<?2 AND ${made}`,
        )
        .bind(
          ...key,
          daysFrom(day, -1),
          list(rules.tally?.(totals, after, points) ?? totals),
          Number(points === rules.most),
        ),
      db
        .prepare(
          `INSERT INTO scores (player, period, game, points, share)
           SELECT ?1, value->>'period', value->>'game', value->>'points', value->>'share'
           FROM json_each(?5) WHERE ${made}
           ON CONFLICT DO UPDATE SET points=points+excluded.points, share=share+excluded.share`,
        )
        .bind(...key, list(scores)),
    );
    if (points === rules.most && !rules.often)
      writes.push(
        db
          .prepare(
            `INSERT INTO reports (kind, dsp, player, detail, created_at)
             SELECT 'scores', ?5, player, game, ?6 FROM records
             WHERE player=?1 AND game=?3 AND perfect>=${PERFECT} AND ${made}
             ON CONFLICT DO NOTHING`,
          )
          .bind(...key, player.dsp.id, now),
      );
  }
  writes.push(records(db, player, day, [game]));
  if (finished) writes.push(team(db, player, day, OVERALL));
  const answers = await db.batch(writes);
  if (!answers[0]!.meta.changes) throw new Fault('moved', 409);
  const mates = finished ? rows(answers.pop()!) : undefined;
  const record = answers.pop()!.results[0] as Kept;
  const scored = points === null || record.rank === null ? [] : [{ game, points }];
  const placed = await places(db, player, day, scored, now);
  const shown = { game, day, given, play: after, kept: record, places: placed[game] };
  return { board: board(shown), team: mates };
}
