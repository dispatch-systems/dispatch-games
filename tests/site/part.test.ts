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

test('a page that lacks one of its own files is loaded again, each time later', () => {
  // The script in the page itself.
  const [, script] = /<script>([^]+?)<\/script>/.exec(readFileSync('index.html', 'utf8'))!;
  let missed!: (event: { target: object }) => void;
  vi.stubGlobal('addEventListener', (_: string, listener: typeof missed) => (missed = listener));
  const later = vi.fn();
  vi.stubGlobal('setTimeout', later);
  new Function(script!)();
  history.replaceState({ reloaded: 5 }, '');
  // A part's, which `part` sees to, and a script's own failure.
  missed({ target: { rel: 'stylesheet', dataset: {} } });
  missed({ target: globalThis });
  expect(later).not.toHaveBeenCalled();
  for (const _ of [1, 2]) missed({ target: { dataset: { needed: '' } } });
  expect(later.mock.calls.map(([, wait]: unknown[]) => wait)).toEqual([1000, 2000]);
  // What `part` keeps there stays.
  expect(history.state).toEqual({ times: 2, reloaded: 5 });
});
