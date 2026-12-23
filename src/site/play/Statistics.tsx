import type { Standing } from '../../api.ts';
import { num } from '../say.ts';
import './statistics.css';

/** A player's record in a game, and what else the game counts. */
export const Statistics = ({
  record: { streak, bestStreak, played, points },
  rows = [],
}: {
  record: Standing;
  rows?: [label: string, value: string | number][];
}) => (
  <>
    <dl className="counts">
      {Object.entries({
        Streak: streak,
        'Best streak': bestStreak,
        Played: played,
        Points: points,
      }).map(([label, count]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{num(count)}</dd>
        </div>
      ))}
    </dl>
    {rows.length > 0 && (
      <dl className="facts-list">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    )}
  </>
);
