import { json } from './respond.ts';

/** Which build is running, once its database has answered too. */
export async function health(env: Env) {
  await env.DB.prepare('SELECT 1 FROM lists LIMIT 1').run();
  return json({ ok: true, version: VERSION });
}
