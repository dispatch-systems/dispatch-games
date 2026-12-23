import { env, exports } from 'cloudflare:workers';
import { expect, test, vi } from 'vitest';

const get = (path: string, init?: RequestInit) =>
  exports.default.fetch(new Request(`https://games.test${path}`, init));

test('health names the build', async () => {
  const response = await get('/api/health');
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(await response.json()).toEqual({ ok: true, version: 'test' });
});

test('health fails with its database, without saying how', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});
  await env.DB.exec('DROP TABLE lists');
  const response = await get('/api/health');
  expect(response.status).toBe(500);
  expect(await response.json()).toEqual({ error: 'internal' });
  expect(log).toHaveBeenCalledOnce();
});

test.each([
  ['GET', '/api/nothing'],
  ['POST', '/api/health'],
])('%s %s is not found', async (method, path) => {
  const response = await get(path, { method, headers: { origin: 'https://games.test' } });
  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: 'not_found' });
});
