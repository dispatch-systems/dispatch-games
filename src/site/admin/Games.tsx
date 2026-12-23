import { GAMES } from '../../games/index.ts';
import { tell } from '../answers.ts';
import { many, num } from '../say.ts';
import { askAs } from '../session.ts';
import type { Looked } from './Dsps.tsx';

/** Fewer days left than this are few. */
const FEW = 30;

/** Every game: whether it is shown, how many played it today, and how long its list lasts. */
export function Games({ all, again }: Looked) {
  const show = (game: string, shown: boolean) => {
    const games = all.games.map((each) => (each.game === game ? { ...each, shown } : each));
    tell('/admin', { ...all, games });
    askAs(`/admin/games/${game}`, { shown }).then(again, again);
  };
  return (
    <ul className="list">
      {all.games.map(({ game, shown, played, left }) => {
        const { name, color, cover } = GAMES.find(({ id }) => id === game)!;
        return (
          <li key={game}>
            <img className="thumb" src={cover} alt="" style={{ background: color }} />
            <span className="who">
              <strong>{name}</strong>
            </span>
            <span className="fact">{num(played)} played today</span>
            <span className={left !== null && left < FEW ? 'fact low' : 'fact'}>
              {left !== null && `${many(left, 'day')} left`}
            </span>
            <button
              type="button"
              className="switch"
              role="switch"
              aria-checked={shown}
              aria-label={`Show ${name}`}
              onClick={() => show(game, !shown)}
            >
              <i />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
