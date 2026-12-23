import { addressOf, GAMES, type Game } from '../../games/index.ts';
import type { Leaderboard, Row, Today } from '../../api.ts';
import { Link } from '../route.tsx';
import { num } from '../say.ts';
import { useToday } from '../session.ts';
import { Page } from '../ui/Page.tsx';
import { Ring } from '../ui/Ring.tsx';
import { Standings } from '../ui/Standings.tsx';
import './home.css';

/** How many of a DSP's players are shown, whoever looks among them. */
const PEEK = 5;

/** The daily games that are shown, in their order. */
export const daily = ({ games }: Today) => GAMES.filter(({ id }) => id in games);

/** The game to go on to: one that was begun before one that wasn't. */
export function nextOf(today: Today): Game | undefined {
  const progress = ({ id }: Game) => today.games[id]!.progress;
  const left = daily(today).filter((game) => progress(game) < 100);
  return left.sort((a, b) => progress(b) - progress(a))[0];
}

/** The games that are played at any time and are shown, in their order. */
export const anytime = ({ bests }: Today) => GAMES.filter(({ id }) => id in bests);

/** The day: the next game, all of them, and how the DSP is doing. */
export function Home() {
  const today = useToday();
  const next = nextOf(today);
  const others = anytime(today);
  return (
    <Page at="/" className="home">
      {next ? (
        <Link className="hero" to={addressOf(next)} style={{ background: next.color }}>
          <img src={next.cover} alt="" />
          <span>
            <strong>{next.name}</strong>
            <b>{today.games[next.id]!.progress ? 'Continue' : 'Play'}</b>
          </span>
        </Link>
      ) : (
        <div className="hero all-done">
          <span>
            <strong>All done</strong>
          </span>
        </div>
      )}
      <div className="rings">
        {daily(today).map((game) => (
          <Ring key={game.id} game={game} board={today.games[game.id]!} />
        ))}
      </div>
      {others.length > 0 && (
        <section className="others">
          <h2>Games</h2>
          <div>
            {others.map((game) => (
              <Link key={game.id} to={addressOf(game)}>
                <img src={game.cover} alt="" style={{ background: game.color }} />
                <strong>{game.name}</strong>
                {!!today.bests[game.id] && <small>Best {num(today.bests[game.id]!)}</small>}
              </Link>
            ))}
          </div>
        </section>
      )}
      <section className="peek">
        <h2>My DSP today</h2>
        <Standings {...peek(today.team)} />
        <Link className="more" to="/leaderboards">
          Leaderboards
        </Link>
      </section>
    </Page>
  );
}

function peek(team: Row[]): Leaderboard {
  const rows = team.slice(0, PEEK);
  const mine = team.find(({ me }) => me);
  if (!mine || rows.includes(mine)) return { rows, mine: null };
  return { rows: rows.slice(0, -1), mine };
}
