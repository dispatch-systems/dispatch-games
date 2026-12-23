import { Refused } from '../games/refused.ts';
import { drawAhead } from './days.ts';
import { Fault } from './fault.ts';
import { lineOf, within } from './limits.ts';
import { forgetOld } from './purge.ts';
import { body, error, json } from './respond.ts';
import { find } from './routes.ts';

/** A page of another address can't act for a player: a browser names the page a request is from,
 * and only the site's own may send one. */
const isOwn = (request: Request) => request.headers.get('origin') === new URL(request.url).origin;

export default {
  async fetch(request, env) {
    const route = find(`${request.method} ${new URL(request.url).pathname}`);
    if (!route) return error('not_found', 404);
    const reads = request.method === 'GET';
    if (!reads && !isOwn(request)) return error('forbidden', 403);
    const { answer, params, cost } = route;
    try {
      await within(env.ADDRESS, lineOf(request), cost);
      const sent = reads ? {} : await body(request);
      const asked = { env, db: env.DB, request, now: Date.now(), params, sent, cost };
      const answered = await answer(asked);
      return answered instanceof Response ? answered : json(answered ?? {});
    } catch (failure) {
      if (failure instanceof Refused) return error(failure.code, 422);
      if (failure instanceof Fault) return error(failure.code, failure.status, failure.more);
      console.error(failure);
      return error('internal', 500);
    }
  },
  /** Once a day, as cloudflare.config.ts says. */
  async scheduled({ scheduledTime }, env) {
    await drawAhead(env.DB, scheduledTime);
    await forgetOld(env.DB, scheduledTime);
  },
} satisfies ExportedHandler<Env>;
