import { health } from './health.ts';
import { error } from './respond.ts';

type Route = (env: Env, request: Request) => Promise<Response>;

/** Every address the API answers, by method. */
const ROUTES: Record<string, Route | undefined> = {
  'GET /api/health': health,
};

export default {
  async fetch(request, env) {
    const route = ROUTES[`${request.method} ${new URL(request.url).pathname}`];
    if (!route) return error('not_found', 404);
    try {
      return await route(env, request);
    } catch (failure) {
      console.error(failure);
      return error('internal', 500);
    }
  },
} satisfies ExportedHandler<Env>;
