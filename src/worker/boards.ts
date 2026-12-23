import type { Leaderboard, Places, Player, Row } from '../api.ts';
import { DAILY } from '../games/servers.ts';
import { dayAt, periodsOf } from './clock.ts';
import { Fault } from './fault.ts';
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
const EVERYONE = `FROM scores CROSS JOIN players player ON player.id=scores.player
  CROSS JOIN dsps ON dsps.id=player.dsp
  WHERE scores.period=?1 AND scores.game=?2 AND dsps.verified=1
    AND player.removed_at IS NULL`;
const STATION = `FROM dsps CROSS JOIN players player ON player.dsp=dsps.id
  CROSS JOIN scores ON scores.player=player.id AND scores.period=?1 AND scores.game=?2
  WHERE dsps.station=?3 AND dsps.verified=1 AND player.removed_at IS NULL`;
/** How many at a station did better than each of ?3's scores, by its game. A station has so few
 * players that its board would mostly be made for one of them alone, so they are counted. */
const AHEAD = `SELECT scores.game, count(*) AS ahead
  FROM dsps CROSS JOIN players player ON player.dsp=dsps.id
  CROSS JOIN scores ON scores.player=player.id AND scores.period=?1
    AND scores.points>?3->>scores.game
  WHERE dsps.station=?2 AND dsps.verified=1 AND player.removed_at IS NULL
  GROUP BY scores.game`;

/** What each player earned for the DSP they are at. `scores` has everything of theirs, so that is
 * what is left of it without what they moved away from. */
const HERE = `SELECT player.dsp, scores.player, scores.points - coalesce((
    SELECT sum(points) FROM moved
    WHERE moved.player=scores.player AND moved.period=?1 AND moved.game=?2
  ), 0) AS points`;
/** What each player earned for each DSP. Someone removed counts as one who moved does. */
const EARNED = `${HERE}
  FROM scores CROSS JOIN players player ON player.id=scores.player
  WHERE scores.period=?1 AND scores.game=?2
  UNION ALL SELECT dsp, player, points FROM moved WHERE period=?1 AND game=?2`;
/** The same for one DSP. */
const EARNED_AT = `${HERE}
  FROM players player CROSS JOIN scores
    ON scores.player=player.id AND scores.period=?1 AND scores.game=?2
  WHERE player.dsp=?3
  UNION ALL SELECT dsp, player, points FROM moved WHERE dsp=?3 AND period=?1 AND game=?2`;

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
  const [, station] = of.split(':');
  const from = station ? STATION : EVERYONE;
  const given = station ? [period, game, station] : [period, game];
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

/** Each board of `wanted`, no older than `freshFor` says. Of many asking for an old one, the first
 * makes it again and the others are given it as it was. Where there is none yet, or only one so old
 * that someone on it may be long gone, each makes it, all under the first one's stamp, so however
 * many ask it is kept. What is made is kept only if nothing ended it meanwhile, as what the
 * platform owner does ends them all. */
async function boards(db: D1Database, wanted: Which[], now: number) {
  const keyOf = ({ of, period, game }: Which) => `${of} ${period} ${game}`;
  const { results } = await db
    .prepare(
      `SELECT key, made_at, stamp, data FROM boards
       WHERE data IS NOT NULL AND key IN (SELECT value FROM json_each(?))`,
    )
    .bind(JSON.stringify(wanted.map(keyOf)))
    .all<{ key: string; made_at: number; stamp: number; data: string }>();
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
        await db
          .prepare('UPDATE boards SET data=? WHERE key=? AND stamp=?')
          .bind(JSON.stringify(made), key, making.stamp)
          .run();
      return made;
    }),
  );
}

/** The place a score has among a board's players: after everyone who did better. */
const placeOf = ({ steps, count }: Made, points: number) =>
  1 + (steps.find(([score]) => score <= points)?.[1] ?? count);

/** The places of each of a player's scores on `day`, by its game. An unverified DSP's have none. */
export async function places(
  db: D1Database,
  { dsp }: Player,
  day: string,
  scores: { game: string; points: number }[],
  now: number,
): Promise<Record<string, Places>> {
  if (!dsp.verified || !scores.length) return {};
  const wanted = scores.map(({ game }): Which => ({ of: 'all', period: day, game }));
  const mine = Object.fromEntries(scores.map(({ game, points }) => [game, points]));
  const [made, { results }] = await Promise.all([
    boards(db, wanted, now),
    db
      .prepare(AHEAD)
      .bind(day, dsp.station, JSON.stringify(mine))
      .all<{ game: string; ahead: number }>(),
  ]);
  const aheadIn = (game: string) => results.find((each) => each.game === game)?.ahead ?? 0;
  return Object.fromEntries(
    scores.map(({ game, points }, i) => [
      game,
      { station: 1 + aheadIn(game), all: placeOf(made[i]!, points) },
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
async function teams(db: D1Database, { dsp }: Player, period: string, game: string, now: number) {
  const [made] = await boards(db, [{ of: 'teams', period, game }], now);
  const all = ranked(made!.rows, dsp.id);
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

/** A leaderboard: `who` is on it, of which `game`, over which `period`. */
export async function leaderboard(
  db: D1Database,
  player: Player,
  { who, game = '', period = '' }: Record<string, string>,
  now: number,
): Promise<Leaderboard> {
  const [day, month, all] = periodsOf(dayAt(now));
  const over = { today: day, month, all }[period];
  if (!over || !(game === OVERALL || Object.hasOwn(DAILY, game))) throw new Fault('not_found', 404);
  if (who === 'dsp') return { rows: rows(await team(db, player, over, game).all()), mine: null };
  if (who === 'teams') return teams(db, player, over, game, now);
  if (who !== 'station' && who !== 'all') throw new Fault('not_found', 404);

  const { id, username, dsp } = player;
  const of = who === 'all' ? 'all' : (`station:${dsp.station}` as const);
  const [[made], score] = await Promise.all([
    boards(db, [{ of, period: over, game }], now),
    db
      .prepare('SELECT points FROM scores WHERE player=? AND period=? AND game=?')
      .bind(id, over, game)
      .first<{ points: number }>(),
  ]);
  const me = { id, name: username, sub: dsp.code };
  return among(made!, me, dsp.verified ? score?.points : undefined);
}
