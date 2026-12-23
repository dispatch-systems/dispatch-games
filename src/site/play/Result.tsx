import { Share2 } from 'lucide-react';
import type { Board } from '../../api.ts';
import type { Game } from '../../games/index.ts';
import { many, nth } from '../say.ts';
import { useToday } from '../session.ts';

/** What a day came to. */
export function Result({ game, board, share }: { game: Game; board: Board; share: () => void }) {
  const { dsp } = useToday().me;
  const { share: score, points, rank, places } = board.result!;
  const place = (at: number | null | undefined) => (at ? nth(at) : '–');
  const outside = (at: number | undefined) => (dsp.verified ? place(at) : 'Not verified');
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
        <div>
          <dt>My DSP</dt>
          <dd>{place(rank)}</dd>
        </div>
        <div>
          <dt>My Station</dt>
          <dd>{outside(places?.station)}</dd>
        </div>
        <div>
          <dt>All DSPs</dt>
          <dd>{outside(places?.all)}</dd>
        </div>
      </dl>
      <button type="button" className="btn" onClick={share}>
        <Share2 size={18} />
        Share
      </button>
    </section>
  );
}
