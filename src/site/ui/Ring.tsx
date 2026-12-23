import { Check } from 'lucide-react';
import type { Board } from '../../api.ts';
import { addressOf, type Game } from '../../games/index.ts';
import { Link } from '../route.tsx';
import './ring.css';

/** A daily game in the ring that fills as its day is played. */
export function Ring({ game, board: { progress } }: { game: Game; board: Board }) {
  const done = progress === 100;
  return (
    <Link className={done ? 'ring done' : 'ring'} to={addressOf(game)}>
      <span className="face" style={{ '--part': `${progress}%`, '--color': game.color }}>
        <img src={game.cover} alt="" />
        {done && (
          <i>
            <Check size={16} strokeWidth={3.4} />
          </i>
        )}
      </span>
      <strong>{game.name}</strong>
      <small>{done ? 'Done' : progress ? 'Continue' : 'Play'}</small>
    </Link>
  );
}
