import { expect, test } from 'vitest';
import type { Board } from '../../src/api.ts';
import { categories, type CategoriesBoard } from '../../src/games/categories/server.ts';
import { share as shareCategories } from '../../src/games/categories/share.ts';
import { vault, type VaultBoard } from '../../src/games/vault/server.ts';
import { share as shareStack } from '../../src/games/stack_up/share.ts';
import { share as shareVault } from '../../src/games/vault/share.ts';
import { share as shareWordy } from '../../src/games/wordy/board.ts';
import { wordy, type WordyBoard } from '../../src/games/wordy/server.ts';
import { Played } from './day.ts';
import { dropsOf } from './stacking.ts';

/** What the server says of any finished day, around what the game does. */
const over = <Shown>(shown: unknown, points: number | null) => {
  const result = { points: points!, share: 0, rank: 1, places: null };
  const record = { played: 1, streak: 12, bestStreak: 12, points: points!, totals: {} };
  return { number: 7, result, record, ...(shown as Shown) } as unknown as Board & Shown;
};

test('a shared Wordy shows its marks and no letters', () => {
  const day = new Played(wordy, { word: 'crane' });
  day.send('guess', { word: 'nacre' });
  const board = over<WordyBoard>(day.send('guess', { word: 'crane' }), day.points());
  expect(shareWordy(board, false).text).toBe(
    'Wordy #7 · 2/6\n\n🟨🟨🟨🟨🟩\n🟩🟩🟩🟩🟩\n\n🔥 12-day streak',
  );
  expect(shareWordy(board, true).text).toContain('🟠🟠🟠🟠🟦');
});

test('a shared Vault shows how near each attempt was and no digits of it', () => {
  const day = new Played(vault, { code: '4096' });
  day.send('guess', { code: '4960' });
  const board = over<VaultBoard>(day.send('guess', { code: '4096' }), day.points());
  expect(shareVault(board).text).toBe('Vault #7 · 2/6\n\n🟩🟨🟨🟨\n🟩🟩🟩🟩\n\n9 points · 0 hints');
});

test('a shared Categories shows the groups each guess took from and no words', () => {
  const groups = ['A', 'B', 'C', 'D'].map((title) => ({
    title,
    words: [1, 2, 3, 4].map((n) => title + n),
  }));
  const day = new Played(categories, { groups, order: Array.from({ length: 16 }, (_, i) => i) });
  for (const tiles of [
    [0, 1, 2, 4],
    [0, 1, 2, 3],
    [4, 5, 6, 7],
  ])
    day.send('guess', { tiles });
  const board = over<CategoriesBoard>(day.send('guess', { tiles: [8, 9, 10, 11] }), day.points());
  expect(shareCategories(board, false).text).toBe(
    'Categories #7 · 4/4\n\n🟨🟨🟨🟩\n🟨🟨🟨🟨\n🟩🟩🟩🟩\n🟦🟦🟦🟦\n🟪🟪🟪🟪\n\n75 pts · 12-day streak',
  );
  expect(shareCategories(board, true).text).toContain('●●●▲');
});

test('a shared Stack Up shows what the round came to beside the player’s best', () => {
  const round = (offs: number[], points: number) => ({
    seed: 9,
    sent: { drops: dropsOf(9, offs) },
    points,
  });
  expect(shareStack(round([0, 20_000, 0], 5), 34).text).toBe(
    '📦 Stack Up  ·  5 points\n\n3 crates  ·  2 perfect\n🏆 Best 34',
  );
  expect(shareStack(round([20_000], 1), 1).text).toContain('1 point\n\n1 crate  ·  0 perfect');
});
