import type { Given } from '../screens.ts';
import { Rounds } from '../shared/Rounds.tsx';
import { ROUNDS } from './cut.ts';
import { cutOff, percent } from './pieces.ts';
import { Pieces } from './Pieces.tsx';
import type { SliceBoard } from './server.ts';

/** The day's cuts, one of them large. */
export const Review = ({ board: { rounds } }: Given<SliceBoard>) => (
  <div className="slice slice-review on-light">
    <Rounds
      rounds={rounds}
      name={(round, at) => {
        const { name, goal } = ROUNDS[at]!;
        return [name, `${percent(Math.abs(cutOff(round) - goal))} off`];
      }}
      board={(at) => (
        <svg key={at} className="board" viewBox="0 0 4000 4000" aria-hidden="true">
          <Pieces round={rounds[at]!} labelled />
        </svg>
      )}
      small={(round) => (
        <svg viewBox="0 0 4000 4000">
          <Pieces round={round} />
        </svg>
      )}
    />
  </div>
);
