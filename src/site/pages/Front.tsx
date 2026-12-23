import { GAMES } from '../../games/index.ts';
import { Link } from '../route.tsx';
import './front.css';

/** What anyone sees before signing in: every game's cover, and the two ways in. */
export function Front() {
  return (
    <main className="front">
      <div className="front-wall">
        {GAMES.map((game) => (
          <div key={game.id} style={{ background: game.color }}>
            <img src={game.cover} alt={game.name} />
          </div>
        ))}
      </div>
      <div className="front-name">
        <h1>Dispatch Games</h1>
        <div>
          <Link className="btn" to="/sign-in">
            Sign in
          </Link>
          <Link className="btn second" to="/claim">
            Claim your DSP
          </Link>
        </div>
      </div>
    </main>
  );
}
