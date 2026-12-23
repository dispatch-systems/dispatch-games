import { useState } from 'react';
import type { Playing } from '../screens.ts';
import { Beside, Scored } from '../shared/Beside.tsx';
import { Progress } from '../shared/Progress.tsx';
import { sum } from '../shared/scores.ts';
import { useRounds } from '../shared/useRounds.ts';
import { Board } from './Board.tsx';
import { ROUNDS, score, smaller, type Line } from './cut.ts';
import { cutOff, percent } from './pieces.ts';
import type { SliceBoard, SliceRound } from './server.ts';

export function Play({ board, send, finish, covered }: Playing<SliceBoard>) {
  const { at, last, busy, guess, next } = useRounds<SliceBoard>({ board, send, finish });
  // A cut shows what it scores at once, before its answer comes.
  const [made, setMade] = useState<{ at: number; round: SliceRound }>();
  const cut = last ?? (made?.at === at ? made.round : undefined);
  const shape = cut?.shape ?? board.shape ?? [];
  const { goal, ask } = ROUNDS[at]!;
  const rounds = cut && !last ? [...board.rounds, cut] : board.rounds;
  const unsent = cut && !last && !busy;

  function slice(line: Line) {
    const share = smaller(shape, line);
    // A line that misses the shape costs nothing.
    if (share === undefined) return;
    setMade({ at, round: { shape, line, points: score(share, goal) } });
    void guess('cut', { line });
  }
  return (
    <div className="slice">
      <Beside
        progress={
          <Progress
            round={at + 1}
            points={sum(rounds.map(({ points }) => points))}
            fills={rounds.map((round) => {
              const share = cutOff(round);
              return `linear-gradient(90deg, var(--off) ${share}%, var(--whole) ${share}%)`;
            })}
          />
        }
        ask={ask}
        board={
          <Board key={at} name={ask} shape={shape} round={cut} slice={slice} covered={covered} />
        }
      >
        <Balance goal={goal} share={cut && cutOff(cut)} />
        {cut && (
          <Scored
            points={cut.points}
            action={unsent ? 'Retry' : at === ROUNDS.length - 1 ? 'See results' : 'Next shape'}
            next={unsent ? () => void guess('cut', { line: cut.line }) : next}
          />
        )}
      </Beside>
    </div>
  );
}

/** The pieces as one bar, with the goal marked on it. */
const Balance = ({ goal, share }: { goal: number; share?: number }) => (
  <div className="balance">
    <div data-cut={share !== undefined}>
      <i style={{ width: `${share ?? 0}%` }} />
      <b style={{ left: `${goal}%` }} />
    </div>
    <p>
      Goal {Number.isInteger(goal) ? `${goal}%` : percent(goal)}
      {share !== undefined && <strong>{percent(Math.abs(share - goal))} off</strong>}
    </p>
  </div>
);
