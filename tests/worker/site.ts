import { env } from 'cloudflare:workers';
import worker from '../../src/worker/index.ts';
import type { Board } from '../../src/worker/plays.ts';
import type { Row } from '../../src/worker/team.ts';
import { signIn, type Player } from '../../src/worker/session.ts';

const ORIGIN = 'https://games.test';
export const { DB } = env;

/** Lists long enough for a few weeks of days. The answers here are nobody's. */
export async function fillLists() {
  const items = [
    ...['crane', 'slate', 'moist', 'llama', 'hello', 'nacre', 'eerie', 'pride', 'vigor', 'plumb']
      .concat(['jazzy', 'fjord', 'waltz', 'quick', 'nymph', 'glyph', 'boxer', 'vodka', 'zebra'])
      .map((word) => ['wordy', word, word]),
    ...Array.from({ length: 125 }, (_, i) => {
      const hex = [i % 5, Math.floor(i / 5) % 5, Math.floor(i / 25)].map((n) =>
        (n * 60).toString(16).padStart(2, '0'),
      );
      return ['huey', hex.join('').toUpperCase(), i % 3 ? `Shade ${i}` : `Red ${i}`];
    }),
    ...Array.from({ length: 20 }, (_, i) => {
      const words = (group: string) => [1, 2, 3, 4].map((n) => `${group}${n} ${i}`);
      const groups = ['A', 'B', 'C', 'D'].map((title) => ({ title, words: words(title) }));
      return ['categories', String(i), JSON.stringify(groups)];
    }),
    ...Array.from({ length: 60 }, (_, i) => {
      const line = `City ${i}|Ohio|${35 + (i % 10)}|${-85 - Math.floor(i / 10)}|`;
      return ['pin_city', `City ${i}`, line];
    }),
  ];
  await DB.prepare(
    `INSERT INTO lists (game, item, data)
     SELECT value->>0, value->>1, value->>2 FROM json_each(?)`,
  )
    .bind(JSON.stringify(items))
    .run();
}

let made = 0;
export async function makeDsp({ verified = false, station = 'DNX4' } = {}) {
  const code = `D${++made}`;
  const { meta } = await DB.prepare(
    `INSERT INTO dsps (code, name, station, verified, invite, created_at)
     VALUES (?1, ?1, ?2, ?3, ?1, 0)`,
  )
    .bind(code, station, Number(verified))
    .run();
  return { id: meta.last_row_id, code, invite: code };
}

/** What was emailed, the last of it first. */
export const mail: { to: string; subject: string }[] = [];
const testEnv = {
  ...env,
  MAIL_FROM: 'games@mail.test',
  EMAIL: {
    send: (message: { to: string; subject: string }) => {
      mail.unshift(message);
      return Promise.resolve({ messageId: '1' });
    },
  },
} as unknown as Env;

/** Someone's browser, signed in or not. */
export class Browser {
  /** The player whose it is, where a test made them. */
  id = 0;
  cookie = '';
  async fetch(path: string, init: RequestInit = {}) {
    const headers = { cookie: this.cookie, origin: ORIGIN, ...(init.headers as object) };
    const request = new Request(ORIGIN + path, { ...init, headers });
    const response = await worker.fetch(request as never, testEnv);
    const cookie = response.headers.get('set-cookie');
    if (cookie) this.cookie = cookie.split(';')[0]!;
    return response;
  }
  /** What a request is answered, and its status. */
  private async answer(path: string, init?: RequestInit): Promise<Answered & { status: number }> {
    const response = await this.fetch(path, init);
    return { ...((await response.json()) as Answered), status: response.status };
  }
  get = (path: string) => this.answer(path);
  post = (path: string, sent: object = {}) =>
    this.answer(path, { method: 'POST', body: JSON.stringify(sent) });
  async today() {
    return (await this.get('/api/today')) as unknown as Today;
  }
  /** Sends a move made on `board`. */
  async move(game: string, name: string, board: { day: string }, turn: number, sent: object) {
    const answer = await this.post(`/api/games/${game}/${name}`, { day: board.day, turn, ...sent });
    return answer as typeof answer & { board: Board & Shown; team?: Row[] };
  }
}
type Answered = Record<string, unknown>;
interface Today {
  me: Player;
  games: Record<string, Board & Shown>;
  team: Row[];
}
/** What a game itself shows, which each test knows. */
type Shown = Record<string, unknown>;

interface Made {
  first?: string;
  last?: string;
  role?: Player['role'];
}
export async function makePlayer(
  dsp: number,
  { first = '', last = '', role = 'player' }: Made = {},
) {
  const { meta } = await DB.prepare(
    `INSERT INTO players (dsp, username, password, first_name, last_name, role, created_at)
     VALUES (?, ?, '', ?, ?, ?, 0)`,
  )
    .bind(dsp, `player${++made}`, first, last, role)
    .run();
  const browser = new Browser();
  browser.id = meta.last_row_id;
  browser.cookie = (await signIn(DB, { id: browser.id, password: '' }, Date.now())).split(';')[0]!;
  return browser;
}

/** Gives a player points in a game over some periods, as finished days would. */
export const earn = (
  player: { id: number },
  game: string,
  points: number,
  periods: string[],
  share = points,
) =>
  DB.prepare(
    `INSERT INTO scores (player, period, game, points, share)
     SELECT ?1, value, ?2, ?3, ?4 FROM json_each(?5)
     UNION ALL SELECT ?1, value, 'overall', ?4, ?4 FROM json_each(?5) WHERE ?2<>'overall'
     ON CONFLICT DO UPDATE SET points=points+excluded.points, share=share+excluded.share`,
  )
    .bind(player.id, game, points, share, JSON.stringify(periods))
    .run();

/** The database, where `happens` does so each time several things have been read or written. */
export const meanwhile = (happens: () => Promise<unknown>) =>
  new Proxy(DB, {
    get: (db, name) => {
      const value = db[name as keyof D1Database] as (...given: unknown[]) => unknown;
      if (name !== 'batch') return value.bind(db);
      return async (...given: unknown[]) => {
        const answer = await value.apply(db, given);
        await happens();
        return answer;
      };
    },
  });

/** What a day of a game was drawn as, answer and all. */
export async function drawn<Day>(game: string, day: string) {
  const row = await DB.prepare('SELECT data FROM days WHERE game=? AND day=?')
    .bind(game, day)
    .first<{ data: string }>();
  return JSON.parse(row!.data) as Day;
}
