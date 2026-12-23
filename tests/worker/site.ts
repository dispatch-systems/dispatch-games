import { env, exports } from 'cloudflare:workers';
import type { Board } from '../../src/worker/plays.ts';
import type { Row } from '../../src/worker/team.ts';
import { signIn } from '../../src/worker/session.ts';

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
export async function makeDsp(verified = false) {
  const code = `D${++made}`;
  const { meta } = await DB.prepare(
    `INSERT INTO dsps (code, name, station, verified, invite, created_at)
     VALUES (?1, ?1, 'DNX4', ?2, ?1, 0)`,
  )
    .bind(code, Number(verified))
    .run();
  return { id: meta.last_row_id, code };
}

/** A signed-in player, as their browser is. */
export class Browser {
  readonly id: number;
  readonly cookie: string;
  constructor(id: number, cookie: string) {
    this.id = id;
    this.cookie = cookie;
  }
  fetch(path: string, init: RequestInit = {}) {
    const headers = { cookie: this.cookie, origin: ORIGIN, ...(init.headers as object) };
    return exports.default.fetch(new Request(ORIGIN + path, { ...init, headers }));
  }
  async today() {
    const response = await this.fetch('/api/today');
    return (await response.json()) as { games: Record<string, Board & Shown>; team: Row[] };
  }
  /** Sends a move made on `board`. */
  async move(game: string, name: string, board: { day: string }, turn: number, sent: object) {
    const body = JSON.stringify({ day: board.day, turn, ...sent });
    const response = await this.fetch(`/api/games/${game}/${name}`, { method: 'POST', body });
    const answer = await response.json();
    return { status: response.status, ...(answer as { board: Board & Shown; team?: Row[] }) };
  }
}
/** What a game itself shows, which each test knows. */
type Shown = Record<string, unknown>;

export async function makePlayer(dsp: number, names: { first?: string; last?: string } = {}) {
  const { meta } = await DB.prepare(
    `INSERT INTO players (dsp, username, password, first_name, last_name, created_at)
     VALUES (?, ?, '', ?, ?, 0)`,
  )
    .bind(dsp, `player${++made}`, names.first ?? '', names.last ?? '')
    .run();
  const cookie = await signIn(DB, meta.last_row_id, Date.now());
  return new Browser(meta.last_row_id, cookie.split(';')[0]!);
}

/** What a day of a game was drawn as, answer and all. */
export async function drawn<Day>(game: string, day: string) {
  const row = await DB.prepare('SELECT data FROM days WHERE game=? AND day=?')
    .bind(game, day)
    .first<{ data: string }>();
  return JSON.parse(row!.data) as Day;
}
