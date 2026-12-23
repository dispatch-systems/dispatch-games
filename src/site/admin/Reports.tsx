import { useState } from 'react';
import type { Report } from '../../api.ts';
import { GAMES } from '../../games/index.ts';
import { tell } from '../answers.ts';
import { askAs } from '../session.ts';
import type { Looked } from './Dsps.tsx';
import { NewUsername } from './Player.tsx';

/** What a report is about, under who. */
function about({ kind, detail, days }: Report) {
  if (kind === 'username') return 'Username';
  if (kind === 'dsp') return `${detail} says it is theirs`;
  const game = GAMES.find(({ id }) => id === detail)?.name;
  return `${game}, highest score ${days} days in a row`;
}

export function Reports({ all, again }: Looked) {
  const [renaming, setRenaming] = useState<Report>();
  const settle = (report: Report, remove = false) => {
    tell('/admin', { ...all, reports: all.reports.filter((each) => each !== report) });
    askAs(`/admin/reports/${report.id}`, { remove }).then(again, again);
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
                <button type="button" className="btn slim" onClick={() => settle(report, true)}>
                  Remove scores
                </button>
              )}
              <button type="button" className="btn second slim" onClick={() => settle(report)}>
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
