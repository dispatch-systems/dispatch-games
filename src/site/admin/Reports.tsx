import { useState, type MouseEvent } from 'react';
import type { Overview, Report } from '../../api.ts';
import { GAMES } from '../../games/index.ts';
import { ask } from '../ask.ts';
import { showAs } from '../asked.ts';
import { many, num } from '../say.ts';
import type { Looked } from './Dsps.tsx';
import { NewUsername } from './Player.tsx';

/** What a report is about, under who. */
function about({ kind, detail, days, points, seconds }: Report) {
  if (kind === 'username') return 'Username';
  if (kind === 'dsp') return `${detail} says it is theirs`;
  const game = GAMES.find(({ id }) => id === detail)?.name;
  if (points !== null) return `${game}: ${num(points)} in ${many(seconds!, 'second')}`;
  return `${game}, highest score ${days} days in a row`;
}

export function Reports({ all, again }: Looked) {
  const [renaming, setRenaming] = useState<Report>();
  const settle = (report: Report, remove = false) => {
    void showAs(
      '/admin',
      ({ reports, ...rest }: Overview) => ({
        ...rest,
        reports: reports.filter(({ id }) => id !== report.id),
      }),
      () => ask(`/admin/reports/${report.id}`, { remove }),
    );
  };
  // The second click of a double one is on the report that came up in its place.
  const once = (then: () => void) => (event: MouseEvent) => {
    if (event.detail < 2) then();
  };
  if (!all.reports.length) return <p className="dim">No reports</p>;
  return (
    <>
      <ul className="list">
        {all.reports.map((report) => (
          <li key={report.id}>
            <b className="code-box">{report.dsp.code}</b>
            <span className="who">
              <strong>{report.username ?? report.dsp.name}</strong>
              <small>{about(report)}</small>
            </span>
            <span className="acts">
              {report.kind === 'username' && (
                <button type="button" className="btn slim" onClick={() => setRenaming(report)}>
                  Change username
                </button>
              )}
              {report.kind === 'scores' && (
                <button
                  type="button"
                  className="btn slim"
                  onClick={once(() => settle(report, true))}
                >
                  Remove scores
                </button>
              )}
              <button
                type="button"
                className="btn second slim"
                onClick={once(() => settle(report))}
              >
                {report.kind === 'dsp' ? 'Done' : 'Ignore'}
              </button>
            </span>
          </li>
        ))}
      </ul>
      {renaming && (
        <NewUsername
          id={renaming.player!}
          username={renaming.username!}
          close={() => setRenaming(undefined)}
          done={again}
        />
      )}
    </>
  );
}
