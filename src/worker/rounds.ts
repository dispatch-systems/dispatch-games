import type { Finished, Player, Round } from '../api.ts';
import type { Scored } from '../games/anytime.ts';
import type { Sent } from '../games/daily.ts';
import { ANYTIME } from '../games/servers.ts';
import { placeReads, places } from './boards.ts';
import { dayAt, periodsOf } from './clock.ts';
import { Fault } from './fault.ts';
import { records, type Kept } from './plays.ts';
import { byId, type Who } from './session.ts';

/** How much longer than since it was given a round may have been played, as clocks differ. */
const SLACK = 2000;

const newSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]!;

interface Held {
  seed: number;
  given_at: number;
  last_seed: number | null;
  last_points: number | null;
}

/** Reads the round a player holds, and whether the game is hidden. */
export const startReads = (db: D1Database, who: Who, game: string) => [
  db
    .prepare(
      `SELECT seed, given_at, last_seed, last_points FROM rounds WHERE player=${who.id} AND game=?2`,
    )
    .bind(who.key, game),
  db.prepare('SELECT game FROM hidden WHERE game=?').bind(game),
];
/** The same, and the player's best of the day. */
export const finishReads = (db: D1Database, who: Who, game: string, now: number) => [
  ...startReads(db, who, game),
  db
    .prepare(`SELECT points FROM scores WHERE player=${who.id} AND period=?2 AND game=?3`)
    .bind(who.key, dayAt(now), game),
];

function heldIn([rounds, hidden]: D1Result[]) {
  if (hidden!.results.length) throw new Fault('no_game', 503);
  return rounds!.results[0] as Held | undefined;
}

/** The round a player holds, or their first. In two tabs it is the same one. */
export async function start(
  db: D1Database,
  player: Player,
  game: string,
  now: number,
  read: D1Result[],
): Promise<Round> {
  const held = heldIn(read);
  if (held) return { seed: held.seed };
  const [, given] = await db.batch<Round>([
    db
      .prepare(
        `INSERT INTO rounds (player, game, seed, given_at) SELECT id, ?, ?, ? FROM players WHERE id=?
         ON CONFLICT DO NOTHING`,
      )
      .bind(game, newSeed(), now, player.id),
    db.prepare('SELECT seed FROM rounds WHERE player=? AND game=?').bind(player.id, game),
  ]);
  const [round] = given!.results;
  if (!round) throw new Fault('gone', 404);
  return round;
}

/** Writes that the round a player holds is finished, what it scored, and the next in its place. */
function writes(
  db: D1Database,
  player: Player,
  game: string,
  held: Held,
  { points, lasted, machine }: Scored,
  next: number,
  now: number,
) {
  const key = [player.id, game, next] as const;
  // What follows from the round is written only if this is what finished it.
  const made = 'EXISTS (SELECT 1 FROM rounds WHERE player=?1 AND game=?2 AND seed=?3)';
  const all = [
    // The platform owner may have hidden the game since it was read.
    db
      .prepare(
        `UPDATE rounds SET seed=?3, given_at=?4, last_seed=seed, last_points=?5
         WHERE player=?1 AND game=?2 AND seed=?6 AND NOT EXISTS (SELECT 1 FROM hidden WHERE game=?2)`,
      )
      .bind(...key, now, points, held.seed),
    db
      .prepare(
        `INSERT INTO records (player, game, played) SELECT ?1, ?2, 1 WHERE ${made}
         ON CONFLICT DO UPDATE SET played=played+1`,
      )
      .bind(...key),
  ];
  if (machine)
    all.push(
      // Not again for one that is no better, whatever was made of the report.
      db
        .prepare(
          `INSERT INTO reports (kind, dsp, player, detail, created_at, points, seconds)
           SELECT 'scores', dsp, id, ?2, ?4, ?5, ?6 FROM players
           WHERE id=?1 AND ${made} AND NOT EXISTS (
             SELECT 1 FROM scores WHERE player=?1 AND period='all' AND game=?2 AND points>=?5
           )
           ON CONFLICT DO NOTHING`,
        )
        .bind(...key, now, points, Math.round(lasted / 1000)),
    );
  // A round that came to nothing is on no board.
  if (points)
    all.push(
      db
        .prepare(
          `INSERT INTO scores (player, period, game, points, share)
           SELECT ?1, value, ?2, ?4, 0 FROM json_each(?5) WHERE ${made}
           ON CONFLICT DO UPDATE SET points=excluded.points WHERE excluded.points>points`,
        )
        .bind(...key, points, JSON.stringify(periodsOf(dayAt(now)))),
    );
  return all;
}

/** Scores the round a player holds, on the day it is heard of, and gives them the next. Refused
 * when it isn't the one they hold, or was played for longer than they have had it. */
export async function finish(
  db: D1Database,
  player: Player,
  game: string,
  sent: Sent,
  now: number,
  read: D1Result[],
): Promise<Finished> {
  const held = heldIn(read);
  // Sent again, as after an answer that was lost.
  const isAgain = !!held && sent.seed === held.last_seed;
  if (!held || !(isAgain || sent.seed === held.seed)) throw new Fault('not_held', 409);
  const scored = ANYTIME[game]!(sent.seed as number, sent);
  const { points, lasted } = scored;
  // Another tab finished it otherwise.
  if (isAgain && points !== held.last_points) throw new Fault('not_held', 409);
  if (!isAgain && lasted > now - held.given_at + SLACK) throw new Fault('too_long', 409);

  const day = dayAt(now);
  const next = isAgain ? held.seed : newSeed();
  const wrote = isAgain ? [] : writes(db, player, game, held, scored, next, now);
  const [before] = read[2]!.results as { points: number }[];
  const best = [{ game, points: Math.max(points, before?.points ?? 0) }];
  const who = byId(player);
  const answers = await db.batch([
    ...wrote,
    records(db, who, day, [game]),
    ...(player.dsp.verified ? placeReads(db, player, day, best) : []),
  ]);
  // Sent twice at once, or hidden meanwhile: what is kept by now says.
  if (wrote.length && !answers[0]!.meta.changes)
    return finish(db, player, game, sent, now, await db.batch(finishReads(db, who, game, now)));
  const [recorded, ...near] = answers.slice(wrote.length);
  const record = recorded!.results[0] as Kept | undefined;
  const rank = record?.rank ?? null;
  const placed = await places(db, player, day, rank === null ? [] : best, now, near);
  return { points, best: record?.points ?? 0, rank, places: placed[game] ?? null, seed: next };
}
