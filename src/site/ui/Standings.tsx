import { memo } from 'react';
import type { Leaderboard, Row } from '../../api.ts';
import { num } from '../say.ts';
import './standings.css';

/** Who comes where: the first three on a podium, and the rest under it. A DSP can have hundreds, so
 * they are drawn again only when they change. */
export const Standings = memo(function Standings({
  rows,
  mine,
  without = '',
}: Leaderboard & {
  /** What `mine` shows where it has no points. */
  without?: string;
}) {
  const podium = rows.length > 2;
  return (
    <div className="standings">
      {podium && (
        <ol className="podium">
          {rows.slice(0, 3).map((row, at) => (
            <Step key={at} at={at} row={row} />
          ))}
        </ol>
      )}
      <ol>
        {(podium ? rows.slice(3) : rows).map((row, i) => (
          <Line key={i} row={row} points={num(row.points)} />
        ))}
        {mine && (
          <Line row={mine} points={mine.points === undefined ? without : num(mine.points)} />
        )}
      </ol>
      {!rows.length && !mine && <p className="dim">No scores yet</p>}
    </div>
  );
});

const Step = ({ at, row }: { at: number; row: Row }) => (
  <li className={`step at-${at} ${row.me ? 'me' : ''}`} aria-current={row.me}>
    <strong>{row.name}</strong>
    <span>
      <b>{row.rank}</b>
      <i>{num(row.points)}</i>
    </span>
  </li>
);

const Line = ({ row, points }: { row: Partial<Row>; points: string }) => (
  <li className={row.me ? 'me' : undefined} aria-current={row.me}>
    <b className="rank">{row.rank}</b>
    <span className="who">
      <strong>{row.name}</strong>
      {row.sub && <small>{row.sub}</small>}
    </span>
    <b className="points">{points}</b>
  </li>
);
