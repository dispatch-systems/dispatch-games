import { waitUntil } from 'cloudflare:workers';
import type { Leaderboard, Places, Player, Row } from '../api.ts';
import { DAILY, isGame } from '../games/servers.ts';
import { dayAt, periodsOf } from './clock.ts';
import { Fault } from './fault.ts';
import { byId, type Who } from './session.ts';
import { OVERALL, rows, team } from './team.ts';

const MINUTE = 60_000;
/** How long a board is shown before it is made again. All time reads everyone who ever played, and
 * changes the least. */
const freshFor = (period: string) => (period === 'all' ? 5 : 1) * MINUTE;
/** How old one may be and still be shown while it is. */
const staleAfter = (period: string) => 2 * freshFor(period);
/** How many a board lists, beside whoever is looking. */
const LISTED = 50;
/** How many scores a board keeps the exact places of, and about how many of those below them. */
const STEPS = 1000;
/** How many of a DSP's best its average is of. It needs that many. */
const TEAM = 5;

/** Someone on a board, or a DSP. */
interface One {
  id: number;
  name: string;
  sub: string;
  points: number;
}
/** A board as it is kept. */
interface Made {
  rows: One[];
  /** Each score from the best, and how many did better. */
  steps: [points: number, ahead: number][];
  count: number;
}
/** Which board: every verified DSP's players, one station's, or the DSPs themselves. */
interface Which {
  of: 'all' | 'teams' | `station:${string}`;
  period: string;
  game: string;
}

// The order the tables are read in is ours: what one station's costs mustn't grow with the rest.
// So is the index of players, as SQLite would sooner read each of them whole.
const SCORERS = `FROM scores
  CROSS JOIN players player INDEXED BY players_board ON player.id=scores.player`;
const EVERYONE = `${SCORERS}
  CROSS JOIN dsps ON dsps.id=player.dsp
  WHERE scores.period=?1 AND scores.game=?2 AND dsps.verified=1
    AND player.removed_at IS NULL`;
const STATION = `FROM dsps CROSS JOIN players player ON player.dsp=dsps.id
  CROSS JOIN scores ON scores.player=player.id AND scores.period=?1 AND scores.game=?2
  WHERE dsps.station=?3 AND dsps.verified=1 AND player.removed_at IS NULL`;
/** How many at a station did better than each of ?3's scores, by its game. A station has so few
 * players that its board would mostly be made for one of them alone, so they are counted. */
const AHEAD = `SELECT scores.game, count(*) AS ahead
  FROM dsps CROSS JOIN players player ON player.dsp=dsps.id CROSS JOIN json_each(?3) mine
  CROSS JOIN scores ON scores.player=player.id AND scores.period=?1 AND scores.game=mine.key
    AND scores.points>mine.value
  WHERE dsps.station=?2 AND dsps.verified=1 AND player.removed_at IS NULL
  GROUP BY scores.game`;

/** What each player earned for each DSP, in parts to add up. `scores` has everything of theirs, so
 * what they moved away from is taken off the DSP they are at. Someone removed counts as one who
 * moved does. */
const EARNED = `SELECT player.dsp, scores.player, scores.points ${SCORERS}
  WHERE scores.period=?1 AND scores.game=?2
  UNION ALL SELECT dsp, player, points FROM moved WHERE period=?1 AND game=?2
  UNION ALL SELECT player.dsp, moved.player, -moved.points
  FROM moved CROSS JOIN players player ON player.id=moved.player
  WHERE moved.period=?1 AND moved.game=?2`;
/** The same for one DSP, each player's added up. */
const EARNED_AT = `SELECT scores.player, scores.points - coalesce((
    SELECT sum(points) FROM moved
    WHERE moved.player=scores.player AND moved.period=?1 AND moved.game=?2
  ), 0) AS points
  FROM players player CROSS JOIN scores
    ON scores.player=player.id AND scores.period=?1 AND scores.game=?2
  WHERE player.dsp=?3
  UNION ALL SELECT player, points FROM moved WHERE dsp=?3 AND period=?1 AND game=?2`;

const TEAMS = `
  WITH people AS (
    SELECT dsp, sum(points) AS points,
      row_number() OVER (PARTITION BY dsp ORDER BY sum(points) DESC) AS place
    FROM (${EARNED}) GROUP BY dsp, player HAVING sum(points)>0
  )
  SELECT dsps.id, dsps.code AS name, dsps.name AS sub, CAST(round(avg(points)) AS INTEGER) AS points
  FROM people JOIN dsps ON dsps.id=people.dsp
  WHERE place<=${TEAM} AND dsps.verified=1
  GROUP BY dsps.id HAVING count(*)=${TEAM} ORDER BY points DESC, name`;

async function make(db: D1Database, { of, period, game }: Which): Promise<Made> {
  if (of === 'teams') {
    const { results } = await db.prepare(TEAMS).bind(period, game).all<One>();
    return { rows: results, steps: [], count: results.length };
  }
  // A DSP may have none yet.
  const [, station] = of.split(':');
  const from = station === undefined ? EVERYONE : STATION;
  const given = station === undefined ? [period, game] : [period, game, station];
  const [best, scores] = await db.batch([
    db
      .prepare(
        `SELECT player.id, player.username AS name, dsps.code AS sub, scores.points ${from}
         ORDER BY scores.points DESC, player.username, player.id LIMIT ${LISTED}`,
      )
      .bind(...given),
    db
      .prepare(
        `SELECT scores.points, count(*) AS count ${from}
         GROUP BY scores.points ORDER BY scores.points DESC`,
      )
      .bind(...given),
  ]);
  let count = 0;
  const steps: Made['steps'] = [];
  for (const level of scores!.results as { points: number; count: number }[]) {
    steps.push([level.points, count]);
    count += level.count;
  }
  const every = Math.ceil(steps.length / STEPS);
  const kept = steps.filter((_, i) => i < STEPS || i % every === 0);
  return {
    rows: best!.results as unknown as One[],
    steps: kept,
    count,
  };
}

const keyOf = ({ of, period, game }: Which) => `${of} ${period} ${game}`;

const KEPT = 'SELECT key, made_at, stamp, data FROM boards WHERE data IS NOT NULL AND key';
/** Reads boards as they are kept. One of `station:` is of the player's. */
const boardsKept = (db: D1Database, who: Who, wanted: Which[]) =>
  db
    .prepare(
      `${KEPT} IN (
         SELECT replace(value, ':', ':' || (SELECT station FROM dsps WHERE id=${who.dsp}))
         FROM json_each(?2)
       )`,
    )
    .bind(who.key, JSON.stringify(wanted.map(keyOf)));

/** Each board of `wanted`, no older than `freshFor` says, from what is `kept` of them. Of many
 * asking for an old one, the first makes it again and the others are given it as it was. Where
 * there is none yet, or only one so old that someone on it may be long gone, each makes it, all
 * under the first one's stamp, so however many ask it is kept. What is made is kept only if nothing
 * ended it meanwhile, as what the platform owner does ends them all. */
function boards(db: D1Database, wanted: Which[], kept: D1Result, now: number) {
  const results = kept.results as { key: string; made_at: number; stamp: number; data: string }[];
  return Promise.all(
    wanted.map(async (which) => {
      const key = keyOf(which);
      const saved = results.find((row) => row.key === key);
      if (saved && saved.made_at > now - freshFor(which.period))
        return JSON.parse(saved.data) as Made;
      const stale = now - staleAfter(which.period);
      const stamp = crypto.getRandomValues(new Uint32Array(1))[0]!;
      const making = await db
        .prepare(
          `INSERT INTO boards (key, made_at, stamp) VALUES (?1, ?2, ?3)
           ON CONFLICT DO UPDATE SET made_at=iif(data IS NULL, made_at, excluded.made_at),
             stamp=iif(data IS NULL, stamp, excluded.stamp), data=iif(made_at>?5, data, NULL)
           WHERE stamp IS ?4 OR data IS NULL
           RETURNING stamp`,
        )
        .bind(key, now, stamp, saved?.stamp ?? null, stale)
        .first<{ stamp: number }>();
      if (saved && !making && saved.made_at > stale) return JSON.parse(saved.data) as Made;
      const made = await make(db, which);
      if (making)
        waitUntil(
          db
            .prepare('UPDATE boards SET data=? WHERE key=? AND stamp=?')
            .bind(JSON.stringify(made), key, making.stamp)
            .run(),
        );
      return made;
    }),
  );
}

/** The place a score has among a board's players: after everyone who did better. */
const placeOf = ({ steps, count }: Made, points: number) =>
  1 + (steps.find(([score]) => score <= points)?.[1] ?? count);

interface Scored {
  game: string;
  points: number;
}
const everyones = (day: string, scores: Scored[]) =>
  scores.map(({ game }): Which => ({ of: 'all', period: day, game }));

/** Reads what `places` goes by. */
export const placeReads = (db: D1Database, player: Player, day: string, scores: Scored[]) => [
  boardsKept(db, byId(player), everyones(day, scores)),
  db
    .prepare(AHEAD)
    .bind(
      day,
      player.dsp.station,
      JSON.stringify(Object.fromEntries(scores.map(({ game, points }) => [game, points]))),
    ),
];

/** The places of each of a player's scores on `day`, by its game. `read` is what `placeReads` found,
 * where it was asked along with something else. An unverified DSP's have none. */
export async function places(
  db: D1Database,
  player: Player,
  day: string,
  scores: Scored[],
  now: number,
  read?: D1Result[],
): Promise<Record<string, Places>> {
  if (!player.dsp.verified || !scores.length) return {};
  const [kept, ahead] = read ?? (await db.batch(placeReads(db, player, day, scores)));
  const made = await boards(db, everyones(day, scores), kept!, now);
  const better = ahead!.results as { game: string; ahead: number }[];
  return Object.fromEntries(
    scores.map(({ game, points }, i) => [
      game,
      {
        station: 1 + (better.find((each) => each.game === game)?.ahead ?? 0),
        all: placeOf(made[i]!, points),
      },
    ]),
  );
}

const ranked = (all: One[], me: number): Row[] =>
  all.map(({ id, name, sub, points }) => ({
    rank: 1 + all.findIndex((one) => one.points === points),
    name,
    sub,
    points,
    me: id === me,
  }));

/** A board of players, for one whose own score may be newer than it. */
function among(made: Made, me: Omit<One, 'points'>, points: number | undefined): Leaderboard {
  const others = made.rows.filter(({ id }) => id !== me.id);
  const row = { name: me.name, sub: me.sub, me: true };
  if (points === undefined) return { rows: ranked(others, me.id), mine: row };
  const rank = placeOf(made, points);
  // First of those level with them.
  const all = [{ ...me, points }, ...others].sort((a, b) => b.points - a.points);
  const listed = ranked(rank > LISTED ? others : all.slice(0, LISTED), me.id);
  return { rows: listed, mine: listed.some((each) => each.me) ? null : { ...row, rank, points } };
}

/** The DSPs against each other. */
async function teams(db: D1Database, { dsp }: Player, period: string, game: string, made: Made) {
  const all = ranked(made.rows, dsp.id);
  const mine = all.find(({ me }) => me);
  const listed = all.slice(0, LISTED);
  if (mine) return { rows: listed, mine: listed.includes(mine) ? null : mine };
  const row = { name: dsp.code, sub: dsp.name, me: true };
  if (!dsp.verified) return { rows: listed, mine: row };
  const score = await db
    .prepare(`SELECT count(DISTINCT player) AS scored FROM (${EARNED_AT}) WHERE points>0`)
    .bind(period, game, dsp.id)
    .first<{ scored: number }>();
  return { rows: listed, mine: { ...row, scored: score!.scored } };
}

const standings = (day: string): Which => ({ of: 'teams', period: day, game: OVERALL });
/** Reads what `standingOf` goes by. */
export const standingReads = (db: D1Database, day: string) =>
  db.prepare(`${KEPT}=?`).bind(keyOf(standings(day)));
/** A DSP's place among the DSPs on `day`, if it has one, and how many do. `read` is what
 * `standingReads` found. */
export async function standingOf(
  db: D1Database,
  dsp: number,
  day: string,
  now: number,
  read: D1Result,
) {
  const [made] = await boards(db, [standings(day)], read, now);
  const mine = ranked(made!.rows, dsp).find(({ me }) => me);
  return { rank: mine?.rank ?? null, of: made!.count };
}

const periodOf = (name: string, now: number) => {
  const [day, month, all] = periodsOf(dayAt(now));
  return { __proto__: null, today: day, month, all }[name];
};

export function boardReads(
  db: D1Database,
  me: Who,
  { who, game = '', period = '' }: Record<string, string>,
  now: number,
) {
  // Nothing is kept of what there is no board of.
  const over = periodOf(period, now) ?? '';
  if (who === 'dsp') return [team(db, me, over, game)];
  const of = who === 'station' ? 'station:' : (who as 'all' | 'teams');
  return [
    boardsKept(db, me, [{ of, period: over, game }]),
    db
      .prepare(`SELECT points FROM scores WHERE player=${me.id} AND period=?2 AND game=?3`)
      .bind(me.key, over, game),
  ];
}

/** A leaderboard: `who` is on it, of which `game`, over which `period`. */
export async function leaderboard(
  db: D1Database,
  player: Player,
  { who, game = '', period = '' }: Record<string, string>,
  now: number,
  [found, scored]: D1Result[],
): Promise<Leaderboard> {
  const over = periodOf(period, now);
  // DSPs are ranked by what their players add up, which is in the daily games alone.
  const isShown = game === OVERALL || (who === 'teams' ? Object.hasOwn(DAILY, game) : isGame(game));
  if (!over || !isShown) throw new Fault('not_found', 404);
  if (who === 'dsp') return { rows: rows(found!), mine: null };
  if (who !== 'station' && who !== 'all' && who !== 'teams') throw new Fault('not_found', 404);

  const { id, username, dsp } = player;
  const of = who === 'station' ? (`station:${dsp.station}` as const) : who;
  const [made] = await boards(db, [{ of, period: over, game }], found!, now);
  if (who === 'teams') return teams(db, player, over, game, made!);
  const [score] = scored!.results as { points: number }[];
  const me = { id, name: username, sub: dsp.code };
  return among(made!, me, dsp.verified ? score?.points : undefined);
}
