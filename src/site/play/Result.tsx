import { Share2 } from 'lucide-react';
import type { Board, Result as Came } from '../../api.ts';
import type { Game } from '../../games/index.ts';
import { many, nth } from '../say.ts';
import { useToday } from '../session.ts';

/** What a day came to. */
export function Result({ game, board, share }: { game: Game; board: Board; share: () => void }) {
  const { share: score, points } = board.result!;
  return (
    <section className="result" aria-label={`${game.name} result`}>
      <p>
        <b>{score}</b> out of 100
      </p>
      <dl className="facts-list">
        {/* What the game itself counts, where that isn't out of 100. */}
        {points !== score && (
          <div>
            <dt>Points</dt>
            <dd>{points}</dd>
          </div>
        )}
        <div>
          <dt>Streak</dt>
          <dd>{many(board.record.streak, 'day')}</dd>
        </div>
        <Places of={board.result!} />
      </dl>
      <button type="button" className="btn" onClick={share}>
        <Share2 size={18} />
        Share
      </button>
    </section>
  );
}

/** Where a score stands, once that is known. */
export function Places({ of }: { of?: Pick<Came, 'rank' | 'places'> }) {
  const { verified } = useToday().me.dsp;
  const place = (at: number | null | undefined) => of && (at ? nth(at) : '–');
  const outside = (at: number | undefined) => (verified ? place(at) : 'Not verified');
  return (
    <>
      {Object.entries({
        'My DSP': place(of?.rank),
        'My Station': outside(of?.places?.station),
        'All DSPs': outside(of?.places?.all),
      }).map(([label, at]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{at}</dd>
        </div>
      ))}
    </>
  );
}
