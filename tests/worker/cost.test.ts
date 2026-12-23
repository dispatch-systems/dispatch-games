import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import type { Board, Round } from '../../src/api.ts';
import { ANYTIME, DAILY } from '../../src/games/servers.ts';
import { dropsOf } from '../games/stacking.ts';
import { DB, drawn, fillLists, makeDsp, makePlayer } from './site.ts';

const DAY = '2030-01-10';
beforeAll(fillLists);
beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(`${DAY}T17:00:00Z`);
  await DB.batch(['dsps', 'boards'].map((table) => DB.prepare(`DELETE FROM ${table}`)));
});
/** Every board is old again. */
const later = () => vi.setSystemTime(Date.now() + 60_000);

/** The database, and the rows read and written through it as Cloudflare counts them: one in an
 * index is one more. A row written costs what a thousand read do. */
function counted() {
  const rows = { read: 0, written: 0 };
  /** What was asked, as a board is written after the answer has gone. */
  const asked: Promise<unknown>[] = [];
  const count = <T>(result: D1Result<T>) => {
    rows.read += result.meta.rows_read;
    rows.written += result.meta.rows_written;
    return result;
  };
  const real = new WeakMap<object, D1PreparedStatement>();
  const prepared = (statement: D1PreparedStatement) => {
    const all = () => {
      const found = statement.all().then(count);
      asked.push(found);
      return found;
    };
    const same = {
      bind: (...given: unknown[]) => prepared(statement.bind(...given)),
      all,
      run: all,
      first: async () => (await all()).results[0] ?? null,
    };
    real.set(same, statement);
    return same;
  };
  const db = {
    prepare: (sql: string) => prepared(DB.prepare(sql)),
    batch: async (all: object[]) => (await DB.batch(all.map((each) => real.get(each)!))).map(count),
  };
  /** The rows it took to do something. */
  const cost = async (does: () => Promise<unknown>) => {
    const before = { ...rows };
    await does();
    await Promise.all(asked.splice(0));
    return { read: rows.read - before.read, written: rows.written - before.written };
  };
  return { cost, db: db as unknown as D1Database };
}

/** `count` verified DSPs at a station, each of twenty players who scored in every game today, this
 * month and before. */
async function fill(station: string, count: number) {
  for (let i = 0; i < count; i++) {
    const { id } = await makeDsp({ verified: true, station });
    await DB.batch([
      DB.prepare(
        `INSERT INTO players (dsp, username, password, created_at)
         SELECT ?, 'mate' || value, '', 0 FROM json_each(?)`,
      ).bind(id, JSON.stringify(Array.from({ length: 20 }, (_, n) => n))),
      DB.prepare(
        `INSERT INTO scores (player, period, game, points, share)
         SELECT players.id, period.value, game.value, 1 + players.id % 5, 1
         FROM players, json_each(?) period, json_each(?) game WHERE dsp=?`,
      ).bind(
        JSON.stringify([DAY, '2030-01', 'all']),
        JSON.stringify([...Object.keys({ ...DAILY, ...ANYTIME }), 'overall']),
        id,
      ),
    ]);
  }
  const { results } = await DB.prepare('SELECT max(id) AS id FROM dsps').all<{ id: number }>();
  return results[0]!.id;
}

/** A day of each game as someone may play it, by what the day is. */
const PLAYED: Record<string, (day: never) => [move: string, sent: object][]> = {
  wordy: ({ word }: { word: string }) => [
    ...['moist', 'llama', 'crane', 'slate']
      .filter((each) => each !== word)
      .slice(0, 3)
      .map((word): [string, object] => ['guess', { word }]),
    ['guess', { word }],
  ],
  huey: () => Array(5).fill(['guess', { hex: '123456' }]),
  vault: ({ code }: { code: string }) => [
    ...['1234', '5678', '9012', '3456', '7890']
      .filter((each) => each !== code)
      .slice(0, 4)
      .map((code): [string, object] => ['guess', { code }]),
    ['guess', { code }],
  ],
  // The first three groups are found after two mistakes, and the last with them.
  categories: ({ order }: { order: number[] }) =>
    [
      [0, 1, 2, 4],
      [0, 1, 2, 3],
      [4, 5, 6, 8],
      [4, 5, 6, 7],
      [8, 9, 10, 11],
    ].map((tiles) => ['guess', { tiles: tiles.map((tile) => order.indexOf(tile)) }]),
  slice: ({ shapes }: { shapes: [number, number][][] }) =>
    shapes.map((shape) => {
      const [x, y] = [0, 1].map((k) =>
        Math.round(shape.reduce((sum, corner) => sum + corner[k]!, 0) / shape.length),
      );
      return [
        'cut',
        {
          line: [
            [x, y! - 2000],
            [x, y! + 2000],
          ],
        },
      ];
    }),
  pin_city: () => Array(5).fill(['pin', { pin: [4000, 3000] }]),
};

test("a player's day reads and writes as many rows as are written here", async () => {
  await fill('DKL2', 6);
  const dsp = await fill('DNX4', 3);
  const player = await makePlayer(dsp);
  // The day is drawn, and another copy of the Worker has read it.
  await player.today();

  const { cost, db } = counted();
  player.db = db;

  const opening = await cost(() => player.today());
  const moves = { read: 0, written: 0 };
  const finishing = { read: 0, written: 0 };
  for (const [game, play] of Object.entries(PLAYED)) {
    later();
    const all = play((await drawn(game, DAY)) as never);
    for (const [turn, [move, sent]] of all.entries()) {
      let board: Board | undefined;
      const { read, written } = await cost(async () => {
        ({ board } = await player.move(game, move, { day: DAY }, turn, sent));
      });
      const last = turn === all.length - 1;
      expect(!!board?.result, `${game}, move ${turn + 1}`).toBe(last);
      const so = last ? finishing : moves;
      so.read += read;
      so.written += written;
    }
  }
  later();
  const coming = await cost(() => player.today());
  const boards = await cost(async () => {
    for (const who of ['dsp', 'station', 'all', 'teams'])
      for (const period of ['today', 'month', 'all'])
        expect(await player.get(`/api/boards/${who}/overall/${period}`)).toMatchObject({
          status: 200,
        });
  });

  // Exact, so whatever changes what a day costs is seen. A change that is meant to is put here.
  expect({ opening, moves, finishing, coming, boards }).toEqual({
    opening: { read: 183, written: 0 },
    moves: { read: 299, written: 29 },
    finishing: { read: 9239, written: 96 },
    coming: { read: 7927, written: 12 },
    boards: { read: 9165, written: 18 },
  });
});

test('a round reads and writes as many rows as are written here', async () => {
  await fill('DKL2', 6);
  const dsp = await fill('DNX4', 3);
  const player = await makePlayer(dsp);
  const { cost, db } = counted();
  player.db = db;

  let seed = 0;
  const play = (points: number) =>
    cost(async () => {
      const sent = { seed, drops: dropsOf(seed, Array(points).fill(0)) };
      const answer = await player.post('/api/rounds/stack_up/finish', sent);
      expect(answer).toMatchObject({ status: 200, points: 2 * points });
      ({ seed } = answer as unknown as Round);
    });
  const start = () =>
    cost(async () => {
      ({ seed } = (await player.post('/api/rounds/stack_up/start')) as unknown as Round);
    });
  const starting = await start();
  const again = await start();
  later();
  const best = await play(3);
  // Within the minute, so everyone's board is as it was.
  vi.setSystemTime(Date.now() + 30_000);
  const worse = await play(2);

  expect({ starting, again, best, worse }).toEqual({
    starting: { read: 7, written: 1 },
    again: { read: 5, written: 0 },
    best: { read: 1350, written: 10 },
    worse: { read: 255, written: 2 },
  });
});
