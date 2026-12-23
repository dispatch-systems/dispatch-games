import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import type { Leaderboard } from '../../api.ts';
import { useAsked } from '../asked.ts';
import { lastLooked, look, type Looking } from '../looking.ts';
import { useToday } from '../session.ts';
import { Choice } from '../ui/Choice.tsx';
import { Page } from '../ui/Page.tsx';
import { Retry } from '../ui/Unreachable.tsx';
import { Standings } from '../ui/Standings.tsx';
import { anytime, daily } from './Home.tsx';
import './boards.css';

const WHO = [
  ['dsp', 'My DSP'],
  ['station', 'My Station'],
  ['all', 'All DSPs'],
  ['teams', 'DSP vs DSP'],
] as const;
const PERIODS = [
  ['today', 'Today'],
  ['month', 'This month'],
  ['all', 'All time'],
] as const;

export default function Boards() {
  const today = useToday();
  const [asked, setAsked] = useState(lastLooked);
  const [seen, setSeen] = useState<{ board: Leaderboard; without: string }>();
  const { game, period } = asked;
  const others = anytime(today);
  const isDaily = (game: string) => !others.some(({ id }) => id === game);
  // DSPs are ranked by the daily games alone.
  const who = asked.who === 'teams' && !isDaily(game) ? 'dsp' : asked.who;
  // As long as the API keeps one before it makes it again.
  const minutes = period === 'all' && who !== 'dsp' ? 5 : 1;
  const { answer, failed, again } = useAsked<Leaderboard>(
    `/boards/${who}/${game}/${period}`,
    minutes * 60_000,
  );
  const ask = (change: Partial<Looking>) => setAsked(look({ ...asked, ...change }));

  // The one before stays up until this one is here.
  if (answer && answer !== seen?.board)
    setSeen({
      board: answer,
      without: who === 'dsp' || today.me.dsp.verified ? unscored(answer) : 'Not verified',
    });

  return (
    <Page at="/leaderboards" className="boards">
      <h1>Leaderboards</h1>
      <div className="picks">
        <Choice
          label="Who"
          value={who}
          options={WHO}
          choose={(who) => ask({ who, game: who === 'teams' && !isDaily(game) ? 'overall' : game })}
        />
        <div>
          <label className="select">
            <select
              aria-label="Game"
              value={game}
              onChange={(event) => ask({ game: event.target.value })}
            >
              <option value="overall">Overall</option>
              {[...daily(today), ...(who === 'teams' ? [] : others)].map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <ChevronDown size={18} />
          </label>
          <Choice
            label="Period"
            value={period}
            options={PERIODS}
            choose={(period) => ask({ period })}
          />
        </div>
      </div>
      {failed ? (
        <Retry again={again} />
      ) : (
        seen && (
          <div className={answer ? undefined : 'before'}>
            <Standings {...seen.board} without={seen.without} />
          </div>
        )
      )}
    </Page>
  );
}

/** What is said of someone verified with no points: how near their DSP is to having some. */
const unscored = ({ mine }: Leaderboard) =>
  mine?.scored === undefined ? 'No score' : `${mine.scored} of 5 players`;
