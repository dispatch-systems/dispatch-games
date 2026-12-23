import { readFileSync } from 'node:fs';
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
  vi.stubGlobal('location', { reload, pathname: '/players' });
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

test('nor is the page someone has gone on to', async () => {
  reachable = true;
  const opening = part(missing);
  location.pathname = '/';
  await expect(opening).rejects.toThrow();
  expect(reload).not.toHaveBeenCalled();
});

test('a page that lacks files of its own is loaded again once, each time later', () => {
  // The script in the page itself.
  const [, script] = /<script>([^]+?)<\/script>/.exec(readFileSync('index.html', 'utf8'))!;
  const listening = new Set<(event: { target: object }) => void>();
  type Listen = (_: string, listener: (event: { target: object }) => void) => void;
  vi.stubGlobal('addEventListener', ((_, listener) => listening.add(listener)) satisfies Listen);
  vi.stubGlobal('removeEventListener', ((_, listener) =>
    listening.delete(listener)) satisfies Listen);
  const later = vi.fn();
  vi.stubGlobal('setTimeout', later);
  // By itself, in no other page.
  for (const name of ['self', 'top']) vi.stubGlobal(name, globalThis);
  const miss = (target: object) => {
    for (const missed of listening) missed({ target });
  };
  history.replaceState({ reloaded: 5 }, '');
  for (let times = 0; times < 7; times++) {
    listening.clear();
    new Function(script!)();
    // A part's, which `part` sees to, and a script's own failure.
    miss({ rel: 'stylesheet', dataset: {} });
    miss(globalThis);
    expect(later).toHaveBeenCalledTimes(times);
    for (const _ of ['script', 'style']) miss({ dataset: { needed: '' } });
  }
  const waits = later.mock.calls.map(([, wait]: unknown[]) => wait);
  expect(waits).toEqual([1000, 2000, 4000, 8000, 16_000, 32_000, 32_000]);
  // What `part` keeps there stays.
  expect(history.state).toEqual({ times: 7, reloaded: 5 });
});
