import type { Board } from '../../api.ts';
import type { Shared } from '../screens.ts';
import type { VaultBoard } from './server.ts';

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

/** How near each attempt was, and none of its digits. */
export function share({ number, result, guesses, hints, limit }: Board & VaultBoard): Shared {
  const { points } = result!;
  const rows = guesses.map(
    ({ placed, misplaced }) =>
      '🟩'.repeat(placed) + '🟨'.repeat(misplaced) + '⬛'.repeat(4 - placed - misplaced),
  );
  const tries = points ? guesses.length : 'X';
  const text = `Vault #${number} · ${tries}/${limit}\n\n${rows.join('\n')}\n\n${many(points, 'point')} · ${many(hints.length, 'hint')}`;
  return { text };
}
