import type { Given } from '../screens.ts';
import { Band } from './Band.tsx';
import type { CategoriesBoard } from './server.ts';

/** The four groups, those not found only outlined. */
export const Review = ({ board: { groups, tiles }, contrast }: Given<CategoriesBoard>) => (
  <div className="categories-review" data-contrast={contrast}>
    {groups.map((group) => (
      <Band
        key={group.level}
        group={group}
        words={group.tiles.map((tile) => tiles[tile]!)}
        contrast={contrast}
      />
    ))}
  </div>
);
