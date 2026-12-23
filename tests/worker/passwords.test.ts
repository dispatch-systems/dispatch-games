import { expect, test } from 'vitest';
import { lock, unlocks } from '../../src/worker/passwords.ts';

test('a password unlocks what it locked, and nothing else does', async () => {
  const kept = await lock('drivers24');
  expect(kept).not.toContain('drivers24');
  expect(await lock('drivers24')).not.toBe(kept);
  expect(await unlocks('drivers24', kept)).toBe(true);
  expect(await unlocks('Drivers24', kept)).toBe(false);
  expect(await unlocks('', kept)).toBe(false);
  // Someone who came from the dashboard and never set one.
  expect(await unlocks('', '')).toBe(false);
  // A letter with its accent typed apart is the same.
  expect(await unlocks('cafe\u0301 au lait', await lock('caf\u00e9 au lait'))).toBe(true);
});
