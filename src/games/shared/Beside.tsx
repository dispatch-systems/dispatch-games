import type { ReactNode } from 'react';
import './beside.css';

/** A round of a game with a board: what is asked and what follows it beside the board, or over
 * and under it where there is room for only one column. */
export const Beside = ({
  progress,
  ask,
  board,
  children,
}: {
  progress: ReactNode;
  ask: string;
  board: ReactNode;
  children: ReactNode;
}) => (
  <div className="beside">
    <div>
      {progress}
      <h2>{ask}</h2>
      {board}
      <div className="foot">{children}</div>
    </div>
  </div>
);

/** What a round scored, and the way on. */
export const Scored = ({
  points,
  action,
  next,
  children,
}: {
  points: number;
  action: string;
  next: () => void;
  children?: ReactNode;
}) => (
  <div className="scored">
    <p role="status">
      {points} <small>/ 100</small>
    </p>
    {children}
    <button type="button" className="btn" onClick={next}>
      {action}
    </button>
  </div>
);
