import { Share2 } from 'lucide-react';
import type { Board } from '../../api.ts';
import { addressOf, type Game } from '../../games/index.ts';
import { nextOf } from '../pages/Home.tsx';
import { Link } from '../route.tsx';
import { many, nth } from '../say.ts';
import { useToday } from '../session.ts';

/** What a day came to, and the next game. */
export function Result({ game, board, share }: { game: Game; board: Board; share: () => void }) {
  const today = useToday();
  const { dsp } = today.me;
  const { share: points, rank, places } = board.result!;
  const next = nextOf(today);
  const place = (at: number | null | undefined) => (at ? nth(at) : '–');
  const outside = (at: number | undefined) => (dsp.verified ? place(at) : 'Not verified');
  return (
    <section className="result" aria-label={`${game.name} result`}>
      <p>
        <b>{points}</b> out of 100
      </p>
      <dl className="facts-list">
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
      <Link className="btn" to={next ? addressOf(next) : '/'}>
        {next ? `Next: ${next.name}` : 'Games'}
      </Link>
      <button type="button" className="btn second" onClick={share}>
        <Share2 size={18} />
        Share
      </button>
    </section>
  );
}
