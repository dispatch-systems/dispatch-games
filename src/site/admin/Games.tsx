import type { Overview } from '../../api.ts';
import { GAMES } from '../../games/index.ts';
import { ask } from '../ask.ts';
import { showAs } from '../asked.ts';
import { many, num } from '../say.ts';

/** Fewer days left than this are few. */
const FEW = 30;

/** Every game: whether it is shown, how many played it today, and how long its list lasts. */
export function Games({ all }: { all: Overview }) {
  const show = (game: string, shown: boolean) => {
    void showAs(
      '/admin',
      ({ games, ...rest }: Overview) => ({
        ...rest,
        games: games.map((each) => (each.game === game ? { ...each, shown } : each)),
      }),
      () => ask(`/admin/games/${game}`, { shown }),
    );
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
