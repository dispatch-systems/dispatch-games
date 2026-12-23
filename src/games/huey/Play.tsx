import type { Playing } from '../screens.ts';
import { Progress } from '../shared/Progress.tsx';
import { sum } from '../shared/scores.ts';
import { useRounds } from '../shared/useRounds.ts';
import { ROUNDS } from './palette.ts';
import { Picker } from './Picker.tsx';
import { ReportColor } from './ReportColor.tsx';
import type { HueyBoard } from './server.ts';

export function Play({ board, send, finish }: Playing<HueyBoard>) {
  const { rounds, name } = board;
  const { busy, last, reveal, next } = useRounds<HueyBoard>({ board, send, finish });
  const round = rounds.length + (last ? 0 : 1);
  return (
    <div className="huey">
      <div>
        <Progress
          round={round}
          points={sum(rounds.map(({ points }) => points))}
          fills={rounds.map(({ target }) => `#${target}`)}
        />
        {last ? (
          <div className="compared">
            <h2>{last.name}</h2>
            <div>
              {[last.guess, last.target].map((hex, i) => (
                <div key={i}>
                  <div style={{ backgroundColor: `#${hex}` }} />
                  <b>{i ? 'Target' : 'Your guess'}</b>
                  <code>#{hex}</code>
                </div>
              ))}
            </div>
            <p role="status">
              {last.points} <small>/ 100</small>
            </p>
            <button type="button" className="btn" onClick={next}>
              {rounds.length === ROUNDS ? 'See results' : 'Next color'}
            </button>
            <ReportColor board={board} send={send} round={rounds.length - 1} />
          </div>
        ) : (
          name && (
            <Picker key={round} name={name} busy={busy} reveal={(hex) => void reveal({ hex })} />
          )
        )}
      </div>
    </div>
  );
}
