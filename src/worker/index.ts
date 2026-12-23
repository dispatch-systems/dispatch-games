import { DAILY } from '../games/servers.ts';
import { Refused } from '../games/refused.ts';
import { drawAhead } from './days.ts';
import { Fault } from './fault.ts';
import { health } from './health.ts';
import { move, today } from './plays.ts';
import { forgetOldDays } from './purge.ts';
import { body, error, json } from './respond.ts';
import { signedIn, type Player } from './session.ts';

/** A request, and what its address and its sender say. */
interface Asked {
  db: D1Database;
  request: Request;
  now: number;
  /** The parts of the address its route names. */
  params: Record<string, string>;
}
type Answer = (asked: Asked) => Promise<unknown>;

/** What only a signed-in player is answered. */
const forPlayers =
  (answer: (asked: Asked & { player: Player }) => Promise<unknown>): Answer =>
  async (asked) => {
    const { player, renew } = await signedIn(asked.db, asked.request, asked.now);
    const response = json(await answer({ ...asked, player }));
    if (renew) response.headers.append('set-cookie', renew);
    return response;
  };

/** Every address the API answers, by method. */
const ROUTES: Record<string, Answer> = {
  'GET /api/health': ({ db }) => health(db),
  'GET /api/today': forPlayers(({ db, player, now }) => today(db, player, now)),
  'POST /api/games/:game/:move': forPlayers(async ({ db, player, now, params, request }) => {
    const { game = '', move: name = '' } = params;
    if (!Object.hasOwn(DAILY, game) || !Object.hasOwn(DAILY[game]!.moves, name))
      throw new Fault('not_found', 404);
    return move(db, player, { game, name }, await body(request), now);
  }),
};

/** The route a method and an address name, with the parts it leaves open. */
function find(asked: string) {
  const given = asked.split('/');
  for (const [route, answer] of Object.entries(ROUTES)) {
    const parts = route.split('/');
    const open = (part: string) => part.startsWith(':');
    if (parts.length !== given.length) continue;
    if (!parts.every((part, i) => open(part) || part === given[i])) continue;
    const params = parts.flatMap((part, i) => (open(part) ? [[part.slice(1), given[i]!]] : []));
    return { answer, params: Object.fromEntries(params) as Record<string, string> };
  }
  return undefined;
}

/** A page of another address can't act for a player: a browser names the page a request is from,
 * and the site's own sends nothing else. */
const isOwn = (request: Request) =>
  request.method === 'GET' || request.headers.get('origin') === new URL(request.url).origin;

export default {
  async fetch(request, env) {
    const route = find(`${request.method} ${new URL(request.url).pathname}`);
    if (!route) return error('not_found', 404);
    if (!isOwn(request)) return error('forbidden', 403);
    const { answer, params } = route;
    try {
      const answered = await answer({ db: env.DB, request, now: Date.now(), params });
      return answered instanceof Response ? answered : json(answered);
    } catch (failure) {
      if (failure instanceof Refused) return error(failure.code, 422);
      if (failure instanceof Fault) return error(failure.code, failure.status);
      console.error(failure);
      return error('internal', 500);
    }
  },
  /** Once a day, as cloudflare.config.ts says. */
  async scheduled({ scheduledTime }, env) {
    await drawAhead(env.DB, scheduledTime);
    await forgetOldDays(env.DB, scheduledTime);
  },
} satisfies ExportedHandler<Env>;
