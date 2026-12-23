import { createScheduledController } from 'cloudflare:test';
import { env } from 'cloudflare:workers';
import { beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { DAILY } from '../../src/games/servers.ts';
import worker from '../../src/worker/index.ts';
import { Browser, DB, drawn, fillLists, makeDsp, makePlayer, meanwhile } from './site.ts';

beforeAll(fillLists);

const at = (day: string) => vi.setSystemTime(`${day}T20:00:00Z`);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('2030-01-10');
});

/** Plays Wordy on `day`: `misses` wrong guesses, then the word unless it is a miss. */
async function wordy(player: Browser, day: string, misses: number) {
  at(day);
  await player.today();
  const { word } = await drawn<{ word: string }>('wordy', day);
  const guesses: string[] = Array.from({ length: Math.min(misses, 6) }, () =>
    word === 'crane' ? 'slate' : 'crane',
  );
  if (misses < 6) guesses.push(word);
  let last;
  for (const [turn, guess] of guesses.entries())
    last = await player.move('wordy', 'guess', { day }, turn, { word: guess });
  return last!;
}

test('every daily game has the same day for everyone, numbered from its first', async () => {
  const [one, other] = await Promise.all([makeDsp(), makeDsp()]);
  const [mine, theirs] = await Promise.all([makePlayer(one.id), makePlayer(other.id)]);
  const { games, team } = await mine.today();
  expect(Object.keys(games).sort()).toEqual(Object.keys(DAILY).sort());
  expect(team).toEqual([]);
  for (const board of Object.values(games))
    expect(board).toMatchObject({
      day: '2030-01-10',
      number: 1,
      resetsAt: Date.parse('2030-01-11T08:00:00Z'),
      progress: 0,
      result: null,
      record: { played: 0, streak: 0, bestStreak: 0, points: 0, totals: {} },
    });
  expect((await theirs.today()).games).toEqual(games);
  at('2030-01-11');
  const next = await mine.today();
  expect(Object.values(next.games).map(({ number }) => number)).toEqual(Array(6).fill(2));
});

test('nothing about a day gives its answer away before it is over', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const { games } = await player.today();
  const hidden = {
    wordy: [(await drawn<{ word: string }>('wordy', '2030-01-10')).word],
    vault: [(await drawn<{ code: string }>('vault', '2030-01-10')).code],
    huey: (await drawn<{ colors: { hex: string }[] }>('huey', '2030-01-10')).colors.map(
      (c) => c.hex,
    ),
    pin_city: (await drawn<{ cities: { at: number[] }[] }>('pin_city', '2030-01-10')).cities.map(
      (city) => JSON.stringify(city.at),
    ),
  };
  for (const [game, answers] of Object.entries(hidden))
    for (const answer of answers) expect(JSON.stringify(games[game])).not.toContain(answer);
  expect(games.categories).toMatchObject({ groups: [], history: null });
});

test('no turn of a day gives away what is still to come', async () => {
  const { id } = await makeDsp();
  const day = '2030-01-10';
  await (await makePlayer(id)).today();
  const { word } = await drawn<{ word: string }>('wordy', day);
  const { code } = await drawn<{ code: string }>('vault', day);
  const { colors } = await drawn<{ colors: { name: string; hex: string }[] }>('huey', day);
  const { cities } = await drawn<{ cities: { name: string; at: number[] }[] }>('pin_city', day);
  const { shapes } = await drawn<{ shapes: number[][][] }>('slice', day);
  const { groups, order } = await drawn<{ groups: { title: string }[]; order: number[] }>(
    'categories',
    day,
  );
  const line = [
    [0, 2000],
    [4000, 2000],
  ];
  const wrong = ['0123', '4567', '8901', '2345', '6789', '1032'].filter((each) => each !== code);
  const across = (tile: number) => [0, 1, 2, 3].map((group) => order.indexOf(4 * group + tile));
  /** For each game its turns but the last, and what nobody may know once `made` of them are. */
  const games: Record<string, { move: string; turns: object[]; secret(made: number): unknown[] }> =
    {
      wordy: {
        move: 'guess',
        turns: Array<object>(5).fill({ word: word === 'crane' ? 'slate' : 'crane' }),
        secret: () => [word],
      },
      vault: {
        move: 'guess',
        turns: wrong.slice(0, 5).map((each) => ({ code: each })),
        secret: () => [code],
      },
      huey: {
        move: 'guess',
        turns: Array<object>(4).fill({ hex: '808080' }),
        secret: (made) => [
          ...colors.slice(made).map(({ hex }) => hex),
          ...colors.slice(made + 1).map(({ name }) => name),
        ],
      },
      pin_city: {
        move: 'pin',
        turns: Array<object>(4).fill({ pin: [4000, 3000] }),
        secret: (made) => [
          ...cities.slice(made).map(({ at }) => at),
          ...cities.slice(made + 1).map(({ name }) => name),
        ],
      },
      slice: {
        move: 'cut',
        turns: Array<object>(4).fill({ line }),
        secret: (made) => shapes.slice(made + 1),
      },
      categories: {
        move: 'guess',
        turns: [0, 1, 2].map((tile) => ({ tiles: across(tile) })),
        secret: () => groups.map(({ title }) => title),
      },
    };
  expect(Object.keys(games).sort()).toEqual(Object.keys(DAILY).sort());
  for (const [game, { move, turns, secret }] of Object.entries(games)) {
    const player = await makePlayer(id);
    for (const [turn, sent] of turns.entries()) {
      const refused = await player.move(game, move, { day }, turn, {});
      const moved = await player.move(game, move, { day }, turn, sent);
      expect(moved).toMatchObject({ status: 200, board: { turn: turn + 1, result: null } });
      const said = JSON.stringify([refused, moved, (await player.today()).games[game]]);
      for (const each of secret(turn + 1)) expect(said).not.toContain(JSON.stringify(each));
    }
  }
});

test('a finished day scores in its game and overall, for the day, the month and all time', async () => {
  const dsp = await makeDsp();
  const player = await makePlayer(dsp.id, { first: 'Maria', last: 'Gomez' });
  const mate = await makePlayer(dsp.id);
  const stranger = await makePlayer((await makeDsp()).id);
  await wordy(stranger, '2030-01-12', 0);
  expect((await wordy(mate, '2030-01-12', 1)).board.result).toEqual({
    points: 5,
    share: 83,
    rank: 1,
    places: null,
  });
  const { board, team } = await wordy(player, '2030-01-12', 2);
  expect(board).toMatchObject({
    progress: 100,
    result: { points: 4, share: 67, rank: 2 },
    record: { played: 1, streak: 1, bestStreak: 1, points: 4 },
  });
  // Their own DSP alone, by the names it knows them by.
  expect(team!.map(({ rank, name, points, me }) => [rank, name, points, me])).toEqual([
    [1, expect.stringMatching(/^player/), 83, false],
    [2, 'Maria G.', 67, true],
  ]);
  const { results } = await DB.prepare(
    'SELECT period, game, points, share FROM scores WHERE player=? ORDER BY period, game',
  )
    .bind(player.id)
    .all();
  expect(results).toEqual(
    ['2030-01', '2030-01-12', 'all'].flatMap((period) => [
      { period, game: 'overall', points: 67, share: 67 },
      { period, game: 'wordy', points: 4, share: 67 },
    ]),
  );
  expect(await player.today()).toMatchObject({ games: { wordy: board }, team });
});

test('days finished in a row make a streak, a miss among them, and a day off ends it', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const record = (played: { board: { record: object } }) => played.board.record;
  expect(record(await wordy(player, '2030-02-27', 0))).toMatchObject({ streak: 1, points: 6 });
  expect(record(await wordy(player, '2030-02-28', 6))).toMatchObject({ streak: 2, points: 6 });
  expect(record(await wordy(player, '2030-03-01', 5))).toMatchObject({ streak: 3, points: 7 });
  // Today may still be played.
  at('2030-03-02');
  expect(record({ board: (await player.today()).games.wordy! })).toMatchObject({ streak: 3 });
  at('2030-03-03');
  expect(record({ board: (await player.today()).games.wordy! })).toMatchObject({
    streak: 0,
    bestStreak: 3,
  });
  // A day begun and left counts as played, and keeps no streak.
  const { games } = await player.today();
  const word =
    (await drawn<{ word: string }>('wordy', '2030-03-03')).word === 'slate' ? 'crane' : 'slate';
  await player.move('wordy', 'guess', games.wordy!, 0, { word });
  expect(record(await wordy(player, '2030-03-04', 0))).toMatchObject({
    played: 5,
    streak: 1,
    bestStreak: 3,
    points: 13,
  });
  const { results } = await DB.prepare(
    "SELECT period, points FROM scores WHERE player=? AND game='wordy' AND length(period)=7 ORDER BY period",
  )
    .bind(player.id)
    .all();
  expect(results).toEqual([
    { period: '2030-02', points: 6 },
    { period: '2030-03', points: 7 },
  ]);
});

test('the database is a trip away, made once for the day and twice for a move', async () => {
  const dsp = await makeDsp({ verified: true });
  const [first, player] = [await makePlayer(dsp.id), await makePlayer(dsp.id)];
  // It has the day's boards made and kept.
  await wordy(first, '2030-01-14', 0);
  const { games } = await player.today();
  const { word } = await drawn<{ word: string }>('wordy', '2030-01-14');
  const alone = Object.getPrototypeOf(DB.prepare('SELECT 1')) as D1PreparedStatement;
  const spies = [
    vi.spyOn(DB, 'batch'),
    ...(['all', 'first', 'run'] as const).map((name) => vi.spyOn(alone, name)),
  ];
  /** How many statements went along on each trip. */
  const trips = async (asking: Promise<unknown>) => {
    await asking;
    const [batches, ...singles] = spies.map(({ mock }) => mock.calls);
    const asked = [
      ...batches!.map(([statements]) => (statements as unknown[]).length),
      ...singles.flat().map(() => 1),
    ];
    for (const spy of spies) spy.mockClear();
    return asked;
  };
  expect(await trips(player.today())).toEqual([6]);
  const board = games.wordy!;
  const wrong = word === 'crane' ? 'slate' : 'crane';
  expect(await trips(player.move('wordy', 'guess', board, 0, { word: wrong }))).toEqual([2, 3]);
  expect(await trips(player.move('wordy', 'guess', board, 1, { word }))).toEqual([2, 7]);
  expect(await trips(player.get('/api/boards/all/wordy/today'))).toEqual([3]);
  for (const spy of spies) spy.mockRestore();
});

test('a move from a board that is behind is refused and changes nothing', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const { games } = await player.today();
  const board = games.vault!;
  const { code } = await drawn<{ code: string }>('vault', board.day);
  const wrong = code === '0123' ? '4567' : '0123';
  expect(
    await player.move('vault', 'guess', { day: '2030-01-09' }, 0, { code: wrong }),
  ).toMatchObject({
    status: 409,
    error: 'moved',
  });
  const first = await player.move('vault', 'guess', board, 0, { code: wrong });
  expect(first.board).toMatchObject({ progress: 16, result: null });
  // The same guess again, as after an answer that was lost.
  expect(await player.move('vault', 'guess', board, 0, { code: wrong })).toMatchObject({
    status: 409,
  });
  // What the rules refuse costs nothing.
  expect(await player.move('vault', 'guess', board, 1, { code: wrong })).toMatchObject({
    status: 422,
    error: 'already_tried',
  });
  const opened = await player.move('vault', 'guess', board, 1, { code });
  expect(opened.board).toMatchObject({
    result: { points: 9 },
    record: { totals: { opened: 1, best: 2 } },
  });
  expect(await player.move('vault', 'guess', board, 2, { code })).toMatchObject({ status: 409 });
  expect((await player.today()).games.vault).toEqual(opened.board);
});

test('a move of someone who goes, or whose DSP does, as it is made', async () => {
  const [from, to] = await Promise.all([makeDsp(), makeDsp()]);
  const player = await makePlayer(from.id);
  for (const day of ['2030-03-02', '2030-03-03']) await wordy(player, day, 0);
  at('2030-03-04');
  const { games } = await player.today();
  const { word } = await drawn<{ word: string }>('wordy', '2030-03-04');
  // Their third perfect day is reported wherever they are by then.
  let acts = [
    `UPDATE players SET dsp=${to.id} WHERE id=${player.id}`,
    `DELETE FROM dsps WHERE id=${from.id}`,
  ];
  player.db = meanwhile(async () => {
    for (const act of acts.splice(0)) await DB.prepare(act).run();
  });
  const { board } = await player.move('wordy', 'guess', games.wordy!, 0, { word });
  expect(board.record).toMatchObject({ streak: 3 });
  const { results } = await DB.prepare("SELECT dsp FROM reports WHERE kind='scores' AND player=?")
    .bind(player.id)
    .all();
  expect(results).toEqual([{ dsp: to.id }]);

  acts = [`DELETE FROM players WHERE id=${player.id}`];
  expect(await player.move('vault', 'hint', games.vault!, 0, {})).toMatchObject({
    status: 409,
    error: 'moved',
  });
  expect(await player.today()).toMatchObject({ error: 'signed_out' });
});

test('of the same last move sent many times at once, one is kept and scored', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const { games } = await player.today();
  const { code } = await drawn<{ code: string }>('vault', games.vault!.day);
  const sent = await Promise.all(
    Array.from({ length: 8 }, () => player.move('vault', 'guess', games.vault!, 0, { code })),
  );
  expect(sent.map(({ status }) => status).sort()).toEqual([200, ...Array<number>(7).fill(409)]);
  const { record } = (await player.today()).games.vault!;
  expect(record).toMatchObject({ played: 1, streak: 1, points: 10, totals: { opened: 1 } });
});

test('a day everyone opens and finishes at once, as the night runs twice, adds up', async () => {
  const day = '2030-06-10';
  // The night ends one nobody has played at that isn't verified.
  const dsp = await makeDsp({ verified: true });
  const players = await Promise.all(Array.from({ length: 12 }, () => makePlayer(dsp.id)));
  vi.setSystemTime(`${day}T07:00:01Z`);
  const night = () =>
    worker.scheduled(createScheduledController({ scheduledTime: new Date() }), env);
  const [, , ...opened] = await Promise.all([night(), night(), ...players.map((p) => p.today())]);
  expect(new Set(opened.map((today) => JSON.stringify(today!.games))).size).toBe(1);
  const { word } = await drawn<{ word: string }>('wordy', day);
  const { code } = await drawn<{ code: string }>('vault', day);
  await Promise.all([
    night(),
    ...players.flatMap((player) => [
      player.move('wordy', 'guess', { day }, 0, { word }),
      player.move('vault', 'guess', { day }, 0, { code }),
      player.move('wordy', 'guess', { day }, 0, { word }),
    ]),
  ]);
  const { results } = await DB.prepare(
    `SELECT period, game, count(*) AS players, min(points) AS least, max(points) AS most
     FROM scores JOIN players ON players.id=scores.player WHERE dsp=?
     GROUP BY period, game ORDER BY period, game`,
  )
    .bind(dsp.id)
    .all();
  expect(results).toEqual(
    ['2030-06', day, 'all'].flatMap((period) =>
      Object.entries({ overall: 200, vault: 10, wordy: 6 }).map(([game, points]) => ({
        period,
        game,
        players: 12,
        least: points,
        most: points,
      })),
    ),
  );
});

test('a day drawn many times at once is one day, and counts what it used once', async () => {
  const left = "FROM lists WHERE game='wordy' AND retired=0 ORDER BY uses, item";
  const { results } = await DB.prepare(`SELECT item ${left}`).all<{ item: string }>();
  // One word left, which every draw is given.
  await DB.prepare("UPDATE lists SET uses=5 WHERE game='wordy' AND item<>?")
    .bind(results[0]!.item)
    .run();
  const player = await makePlayer((await makeDsp()).id);
  at('2030-04-01');
  const days = await Promise.all(Array.from({ length: 5 }, () => player.today()));
  expect(new Set(days.map(({ games }) => JSON.stringify(games))).size).toBe(1);
  const { uses } = (await DB.prepare('SELECT uses FROM lists WHERE item=?')
    .bind(results[0]!.item)
    .first<{ uses: number }>())!;
  expect(uses).toBe(1);
});

test('a finish that arrives after the next day is over leaves that one as it is', async () => {
  const player = await makePlayer((await makeDsp()).id);
  await wordy(player, '2030-04-11', 0);
  await wordy(player, '2030-04-10', 0);
  at('2030-04-11');
  const { record } = (await player.today()).games.wordy!;
  expect(record).toMatchObject({ played: 2, streak: 1, points: 12 });
});

test('a color is reported after the palette is over, and scores nothing again', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const { games } = await player.today();
  const board = games.huey!;
  const { colors } = await drawn<{ colors: { hex: string }[] }>('huey', board.day);
  for (const [turn, { hex }] of colors.entries())
    await player.move('huey', 'guess', board, turn, { hex });
  const over = await player.move('huey', 'report', board, 5, { round: 2 });
  expect(over.status).toBe(200);
  expect(over.team).toBeUndefined();
  expect(over.board).toMatchObject({
    result: { points: 500, share: 100 },
    record: { played: 1, points: 500, streak: 1 },
  });
  expect((over.board.rounds as { reported: boolean }[]).map(({ reported }) => reported)).toEqual([
    false,
    false,
    true,
    false,
    false,
  ]);
});

test('only a signed-in player is answered, and only from the site itself', async () => {
  const player = await makePlayer((await makeDsp()).id);
  expect(await new Browser().get('/api/today')).toMatchObject({ status: 401, error: 'signed_out' });
  const stolen = { method: 'POST', body: '{}', headers: { origin: 'https://elsewhere.test' } };
  expect((await player.fetch('/api/games/wordy/guess', stolen)).status).toBe(403);
  for (const path of ['/api/games/chess/guess', '/api/games/wordy/toString', '/api/games/wordy'])
    expect((await player.fetch(path, { method: 'POST', body: '{}' })).status).toBe(404);
  for (const body of ['', '[]', 'null', '7'])
    expect((await player.fetch('/api/games/wordy/guess', { method: 'POST', body })).status).toBe(
      400,
    );
  await DB.prepare('UPDATE players SET removed_at=1 WHERE id=?').bind(player.id).run();
  expect(await player.get('/api/today')).toMatchObject({ status: 403, error: 'removed' });
});

test('a sign-in in use lasts, and is renewed once a month at most', async () => {
  const player = await makePlayer((await makeDsp()).id);
  const headers = { 'x-player': String(player.id) };
  const renewed = async (init: RequestInit = { headers }) =>
    (await player.fetch('/api/today', init)).headers.get('set-cookie');
  at('2030-01-20');
  expect(await renewed()).toBeNull();
  at('2030-02-20');
  // One that is asked for before anyone knows who is there may come after they are.
  expect(await renewed({})).toBeNull();
  expect(await renewed()).toContain('Max-Age=34560000');
  expect(await renewed()).toBeNull();
  at('2031-02-20');
  expect(await renewed()).toContain(player.cookie.split(';')[0]);
  at('2032-06-20');
  expect((await player.fetch('/api/today')).status).toBe(401);
});

test('each night draws the week ahead, and forgets days over two months old', async () => {
  const player = await makePlayer((await makeDsp({ verified: true })).id);
  await wordy(player, '2030-05-01', 0);
  const count = async (sql: string) =>
    (await DB.prepare(`SELECT count(*) AS n FROM ${sql}`).bind(player.id).first<{ n: number }>())!
      .n;
  const night = (time: string) =>
    worker.scheduled(createScheduledController({ scheduledTime: new Date(time) }), env);
  await night('2030-06-30T08:10:00Z');
  expect(await count('plays WHERE player=?')).toBe(1);
  await night('2030-07-01T08:10:00Z');
  expect(await count('plays WHERE player=?')).toBe(0);
  const { results } = await DB.prepare(
    "SELECT period FROM scores WHERE player=? AND game='wordy' ORDER BY period",
  )
    .bind(player.id)
    .all();
  expect(results).toEqual([{ period: '2030-05' }, { period: 'all' }]);
  const ahead = await DB.prepare(
    "SELECT day, count(*) AS games FROM days WHERE day BETWEEN '2030-07-01' AND '2030-12-31' GROUP BY day ORDER BY day",
  ).all();
  expect(ahead.results).toHaveLength(8);
  expect(ahead.results.at(-1)).toEqual({ day: '2030-07-08', games: 6 });
});

test('a game with an empty list is left out, and the others go on', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  const player = await makePlayer((await makeDsp()).id);
  await DB.prepare("UPDATE lists SET retired=1 WHERE game='categories'").run();
  at('2031-01-01');
  const { games } = await player.today();
  expect(Object.keys(games)).not.toContain('categories');
  expect(Object.keys(games)).toHaveLength(5);
  expect(log).toHaveBeenCalled();
  const refused = await player.move('categories', 'guess', { day: '2031-01-01' }, 0, {
    tiles: [0, 1, 2, 3],
  });
  expect(refused).toMatchObject({ status: 503, error: 'no_game_today' });
});
