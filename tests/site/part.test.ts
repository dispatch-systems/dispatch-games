import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { part } from '../../src/site/part.ts';

const missing = () => Promise.reject(new TypeError('Failed to fetch'));
const reload = vi.fn();
let reachable: boolean;

beforeEach(() => {
  reload.mockClear();
  vi.stubGlobal('history', {
    state: null,
    replaceState: (state: object) => Object.assign(history, { state }),
  });
  vi.stubGlobal('location', { reload });
  vi.stubGlobal('fetch', () => (reachable ? Promise.resolve(new Response()) : missing()));
});
afterEach(() => vi.unstubAllGlobals());

test('a page that lacks a part is loaded again, once, and never without a connection', async () => {
  reachable = false;
  await expect(part(missing)).rejects.toThrow();
  expect(reload).not.toHaveBeenCalled();
  reachable = true;
  void part(missing);
  await vi.waitFor(() => expect(reload).toHaveBeenCalledOnce());
  await expect(part(missing)).rejects.toThrow();
  expect(reload).toHaveBeenCalledOnce();
});
