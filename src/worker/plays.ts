import type { Board, Moved, Places, Player, Today } from '../api.ts';
import type { Sent } from '../games/daily.ts';
import { ANYTIME, DAILY } from '../games/servers.ts';
import { placeReads, places } from './boards.ts';
import { dayAt, daysFrom, endOf, periodsOf } from './clock.ts';
import { dayReads, daysOn, type Day } from './days.ts';
import { Fault } from './fault.ts';
import { byId, type Who } from './session.ts';
import { OVERALL, rows, team } from './team.ts';

/** How many days in a row of the highest score there is are looked at. */
const PERFECT = 3;

const shareOf = (game: string, points: number) => Math.round((100 * points) / DAILY[game]!.most);
const list = (values: unknown) => JSON.stringify(values);

export interface Kept {
  game: string;
  played: number;
  streak: number;
  best_streak: number;
  finished: string;
  totals: string;
  points: number | null;
  rank: number | null;
}

/** A player's record in each of `games`, and their place on `day` where they have one. */
export const records = (db: D1Database, who: Who, day: string, games: string[]) =>
  db
    .prepare(
      `SELECT record.*, total.points, (
         SELECT 1 + count(better.player) FROM scores mine
         LEFT JOIN players mate ON mate.dsp=${who.dsp} AND mate.removed_at IS NULL
         LEFT JOIN scores better ON better.player=mate.id AND better.period=?2
           AND better.game=mine.game AND better.points>mine.points
         WHERE mine.player=${who.id} AND mine.period=?2 AND mine.game=record.game
         GROUP BY mine.player
       ) AS rank
       FROM records record
       LEFT JOIN scores total ON total.player=${who.id} AND total.period='all' AND total.game=record.game
       WHERE record.player=${who.id} AND record.game IN (SELECT value FROM json_each(?3))`,
    )
    .bind(who.key, day, list(games));

/** What `board` is of: a game's day, and a player's play and record. */
interface Shown {
  game: string;
  day: string;
  given: Day;
  play: unknown;
  kept?: Kept;
  places?: Places;
}

/** How far a play is, in percent. A day begun shows that it is, as Vault's does with only a hint
 * taken. */
export function progressOf(game: string, play: unknown, points: number | null) {
  const rules = DAILY[game]!;
  if (points !== null) return 100;
  return rules.turn(play) ? Math.min(99, Math.max(1, Math.floor(100 * rules.progress(play)))) : 0;
}

function board({ game, day, given, play, kept, places }: Shown): Board {
  const rules = DAILY[game]!;
  const points = rules.points(play, given.data);
  return {
    ...rules.view(play, given.data),
    day,
    number: given.number,
    resetsAt: endOf(day),
    turn: rules.turn(play),
    progress: progressOf(game, play, points),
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

export function todayReads(db: D1Database, who: Who, now: number) {
  const day = dayAt(now);
  return [
    db
      .prepare(`SELECT game, play, points FROM plays WHERE player=${who.id} AND day=?2`)
      .bind(who.key, day),
    records(db, who, day, Object.keys(DAILY)),
    team(db, who, day, OVERALL),
    db.prepare('SELECT game FROM hidden'),
    db
      .prepare(
        `SELECT game, points FROM scores WHERE player=${who.id} AND period='all'
           AND game IN (SELECT value FROM json_each(?2))`,
      )
      .bind(who.key, list(Object.keys(ANYTIME))),
    ...dayReads(db, day),
  ];
}

/** The player's day so far in every daily game, their best in the others, and how their DSP's day
 * is going. */
export async function today(
  db: D1Database,
  player: Player,
  now: number,
  [plays, kept, mates, hidden, best, drawn]: D1Result[],
): Promise<Today> {
  const day = dayAt(now);
  const days = await daysOn(db, day, drawn);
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
  const scores = best!.results as { game: string; points: number }[];
  const bests = Object.keys(ANYTIME)
    .filter((game) => !off.includes(game))
    .map((game) => [game, scores.find((each) => each.game === game)?.points ?? 0]);
  return {
    me: player,
    games: Object.fromEntries(boards) as Record<string, Board>,
    bests: Object.fromEntries(bests) as Record<string, number>,
    team: rows(mates!),
  };
}

/** What a move goes by: the player's play and what their record counts, if they have either, and
 * whether the game is hidden. */
interface Going {
  play: string | null;
  stamp: number | null;
  totals: string;
  off: number;
}

export function moveReads(db: D1Database, who: Who, game: string, now: number) {
  const day = dayAt(now);
  return [
    db
      .prepare(
        `SELECT play, stamp, coalesce(totals, '{}') AS totals, hidden.game IS NOT NULL AS off
         FROM (SELECT ${who.id} AS id) player
         LEFT JOIN plays ON plays.player=player.id AND plays.day=?2 AND plays.game=?3
         LEFT JOIN records ON records.player=player.id AND records.game=?3
         LEFT JOIN hidden ON hidden.game=?3`,
      )
      .bind(who.key, day, game),
    ...dayReads(db, day),
  ];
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
  [found, drawn]: D1Result[],
): Promise<Moved> {
  const rules = DAILY[game]!;
  const day = dayAt(now);
  const given = (await daysOn(db, day, drawn))[game];
  const kept = found!.results[0] as Going;
  if (!given || kept.off) throw new Fault('no_game_today', 503);
  const before: unknown = kept.play ? JSON.parse(kept.play) : rules.start;
  const over = rules.points(before, given.data) !== null;
  if (sent.day !== day || sent.turn !== rules.turn(before) || (over && !rules.late?.includes(name)))
    throw new Fault('moved', 409);

  const after = rules.moves[name]!(before, sent, given.data);
  const points = rules.points(after, given.data);
  const stamp = crypto.getRandomValues(new Uint32Array(1))[0]!;
  const key = [player.id, day, game, stamp] as const;
  // What follows from the move is written only if the move was: the stamp says it is this one.
  const made = 'EXISTS (SELECT 1 FROM plays WHERE player=?1 AND day=?2 AND game=?3 AND stamp=?4)';
  // The platform owner may have hidden the game since it was read, or removed its scores.
  const open = `NOT EXISTS (SELECT 1 FROM hidden WHERE game=?3)
    AND coalesce((SELECT totals FROM records WHERE player=?1 AND game=?3), '{}')=?7`;
  const writes = kept.play
    ? [
        db
          .prepare(
            `UPDATE plays SET play=?5, points=?6, stamp=?4
             WHERE player=?1 AND day=?2 AND game=?3 AND stamp=?8 AND ${open}`,
          )
          .bind(...key, list(after), points, kept.totals, kept.stamp),
      ]
    : [
        db
          .prepare(
            `INSERT INTO plays (player, day, game, stamp, play, points)
             SELECT id, ?2, ?3, ?4, ?5, ?6 FROM players WHERE id=?1 AND ${open}
             ON CONFLICT DO NOTHING`,
          )
          .bind(...key, list(after), points, kept.totals),
        db
          .prepare(
            `INSERT INTO records (player, game, played) SELECT ?1, ?3, 1 WHERE ${made}
             ON CONFLICT DO UPDATE SET played=played+1`,
          )
          .bind(...key),
      ];
  const finished = points !== null && !over;
  if (finished) {
    const totals = JSON.parse(kept.totals) as Record<string, number>;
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
             SELECT 'scores', players.dsp, player, game, ?5
             FROM records JOIN players ON players.id=player
             WHERE player=?1 AND game=?3 AND perfect>=${PERFECT} AND ${made}
             ON CONFLICT DO NOTHING`,
          )
          .bind(...key, now),
      );
  }
  const who = byId(player);
  const seen = [records(db, who, day, [game])];
  if (points !== null && player.dsp.verified)
    seen.push(...placeReads(db, player, day, [{ game, points }]));
  if (finished) seen.push(team(db, who, day, OVERALL));
  const answers = await db.batch([...writes, ...seen]);
  if (!answers[0]!.meta.changes) throw new Fault('moved', 409);
  const [recorded, ...near] = answers.slice(writes.length);
  const mates = finished ? rows(near.pop()!) : undefined;
  const record = recorded!.results[0] as Kept;
  const scored = points === null || record.rank === null ? [] : [{ game, points }];
  const placed = await places(db, player, day, scored, now, near);
  const shown = { game, day, given, play: after, kept: record, places: placed[game] };
  return { board: board(shown), team: mates };
}
