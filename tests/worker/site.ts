import { env } from 'cloudflare:workers';
import worker from '../../src/worker/index.ts';
import type { Board, Player, Row } from '../../src/api.ts';
import { signIn } from '../../src/worker/session.ts';

import { LISTS } from '../lists.ts';

const ORIGIN = 'https://games.test';
export const { DB } = env;

export async function fillLists() {
  await DB.prepare(
    `INSERT INTO lists (game, item, data)
     SELECT value->>0, value->>1, value->>2 FROM json_each(?)`,
  )
    .bind(JSON.stringify(LISTS))
    .run();
}

let made = 0;
export async function makeDsp({ verified = false, station = 'DNX4' } = {}) {
  const code = `D${++made}`;
  const invite = `d${made}`;
  const { meta } = await DB.prepare(
    `INSERT INTO dsps (code, name, station, verified, invite, created_at)
     VALUES (?1, ?1, ?2, ?3, ?4, 0)`,
  )
    .bind(code, station, Number(verified), invite)
    .run();
  return { id: meta.last_row_id, code, invite };
}

/** What was emailed, the last of it first. */
export const mail: { to: string; subject: string }[] = [];
export const testEnv = {
  ...env,
  DISPATCH_SECRET: 'what the two share',
  MAIL_FROM: 'games@mail.test',
  EMAIL: {
    send: (message: { to: string; subject: string }) => {
      mail.unshift(message);
      return Promise.resolve({ messageId: '1' });
    },
  },
} as unknown as Env;

let browsers = 0;
/** Someone's browser, signed in or not, at an address of its own unless it is given one. */
export class Browser {
  readonly address: string;
  constructor(address = `10.0.0.${browsers++}`) {
    this.address = address;
  }
  /** The player whose it is, where a test made them. */
  id = 0;
  cookie = '';
  /** What the Worker is given for its database. */
  db = DB;
  async fetch(path: string, init: RequestInit = {}) {
    const headers = {
      cookie: this.cookie,
      origin: ORIGIN,
      'cf-connecting-ip': this.address,
      ...(init.headers as object),
    };
    const request = new Request(ORIGIN + path, { ...init, headers });
    const response = await worker.fetch(request as never, { ...testEnv, DB: this.db });
    const cookies = response.headers.getSetCookie();
    if (cookies.length) this.cookie = cookies.map((each) => each.split(';')[0]!).join('; ');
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
  bests: Record<string, number>;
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
  const { cookies } = await signIn(DB, { id: browser.id, password: '' }, Date.now());
  browser.cookie = cookies[0]!.split(';')[0]!;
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
