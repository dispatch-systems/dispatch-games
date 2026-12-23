import { ChartNoAxesColumn, ChevronLeft, CircleHelp, Contrast, Trophy } from 'lucide-react';
import { use, useState, type ReactNode } from 'react';
import type { Board, Moved, Today } from '../../api.ts';
import { GAMES, type Game } from '../../games/index.ts';
import { Refusal } from '../ask.ts';
import { keep, recall } from '../kept.ts';
import { lookAt } from '../looking.ts';
import { Elsewhere, go, Link } from '../route.tsx';
import { askAs, load, take, useToday, whose } from '../session.ts';
import { Page } from '../ui/Page.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { Result } from './Result.tsx';
import { screensOf } from './screens.ts';
import { ShareSheet } from './ShareSheet.tsx';
import { Statistics } from './Statistics.tsx';
import './play.css';

/** The refusals that aren't the game's own: the board is behind, or the day is over. */
const BEHIND = ['moved', 'no_game_today'];

/** A game's page. */
export default function Play({ id }: { id: string }) {
  const board = useToday().games[id];
  const game = GAMES.find((each) => each.id === id)!;
  // It may be hidden, or have nothing to draw a day from.
  if (!board) return <Elsewhere to="/" />;
  // A new day is a new game.
  return <Day key={board.day} game={game} board={board} />;
}

type Open = 'guide' | 'statistics' | 'share';

function Day({ game, board }: { game: Game; board: Board }) {
  const by = whose(useToday().me);
  const { id } = game;
  const screens = use(screensOf(id));
  const { Play, Review, HowToPlay } = screens;
  const [seeing, setSeeing] = useState(false);
  const [unsent, setUnsent] = useState(false);
  const [contrast, setContrast] = useState(() => !!recall<boolean>(`contrast ${id}`));
  // How to play shows by itself to someone who never has.
  const isNew = !board.record.played && !recall(`guided ${id}`);
  const [open, setOpen] = useState<Open | undefined>(isNew ? 'guide' : undefined);
  const close = () => {
    if (open === 'guide') keep(`guided ${id}`, true);
    setOpen(undefined);
  };

  async function send(
    move: string,
    said: object = {},
    isAgain = false,
  ): Promise<Board | undefined> {
    setUnsent(false);
    const { day, turn } = board;
    let next: Board | undefined;
    try {
      const moved = await askAs<Moved>(`/games/${id}/${move}`, { day, turn, ...said });
      // Its last move is seen before what the day came to.
      if (moved.team) setSeeing(true);
      take(id, moved);
      next = moved.board;
    } catch (failure) {
      const why = failure instanceof Refusal ? failure.code : undefined;
      if (why === 'too_many') return void setUnsent(true);
      if (why && !BEHIND.includes(why)) throw failure;
      // It may have been kept with its answer lost, or another tab be ahead: the day as it now
      // is says. One that is over goes on to what it came to. Another tab may also have signed
      // someone else in, whose move it isn't.
      const now = await load().catch((): Today | undefined => undefined);
      const found = now && whose(now.me) === by ? now.games[id] : undefined;
      if (found?.day === day && found.turn > turn) next = found;
      // It never got there, and now it may.
      else if (found?.day === day && !isAgain) return send(move, said, true);
      else setUnsent(true);
    }
    return next;
  }

  const given = { board, send, contrast };
  const playing = !board.result || seeing;
  return (
    <Page at="/" className="play">
      <Top game={game}>
        {screens.contrasts && (
          <Tool
            name="High contrast"
            pressed={contrast}
            press={() => {
              setContrast(!contrast);
              keep(`contrast ${id}`, !contrast);
            }}
          >
            <Contrast size={18} />
          </Tool>
        )}
        <Tool name="Statistics" press={() => setOpen('statistics')}>
          <ChartNoAxesColumn size={18} />
        </Tool>
        <Tool name="How to play" press={() => setOpen('guide')}>
          <CircleHelp size={18} />
        </Tool>
      </Top>
      {playing ? (
        <div className="room">
          <div className="stage">
            {unsent && (
              <p className="error" role="alert">
                Couldn’t connect. Try again.
              </p>
            )}
            <Play {...given} finish={() => setSeeing(false)} covered={!!open} />
          </div>
        </div>
      ) : (
        <div className="over">
          <section className="review on-dark" style={{ background: game.color }}>
            <Review {...given} />
          </section>
          <Result game={game} board={board} share={() => setOpen('share')} />
        </div>
      )}
      {open === 'guide' && (
        <Guide close={close} playing={playing}>
          <HowToPlay contrast={contrast} />
        </Guide>
      )}
      {open === 'statistics' && (
        <Sheet title="Statistics" close={close}>
          <Statistics record={board.record} rows={screens.statistics?.(board.record)} />
        </Sheet>
      )}
      {open === 'share' && (
        <ShareSheet game={game} shared={screens.share(board, contrast)} close={close} />
      )}
    </Page>
  );
}

/** What is over a game: the way back, its name, and its buttons. */
export const Top = ({ game: { id, name }, children }: { game: Game; children: ReactNode }) => (
  <header>
    <Link className="btn second slim" to="/" back aria-label="Games">
      <ChevronLeft size={18} />
      <span>Games</span>
    </Link>
    <h1>{name}</h1>
    <div>
      {children}
      <Tool
        name="Leaderboard"
        press={() => {
          lookAt(id);
          go('/leaderboards');
        }}
      >
        <Trophy size={18} />
      </Tool>
    </div>
  </header>
);

/** How a game is played, over it. */
export const Guide = ({
  close,
  playing,
  children,
}: {
  close: () => void;
  playing: boolean;
  children: ReactNode;
}) => (
  <Sheet title="How to play" close={close}>
    {children}
    <button type="button" className="btn" onClick={close}>
      {playing ? 'Play' : 'OK'}
    </button>
  </Sheet>
);

/** One of the buttons over a game, by its name where there is room. */
export const Tool = ({
  name,
  press,
  pressed,
  children,
}: {
  name: string;
  press: () => void;
  pressed?: boolean;
  children: ReactNode;
}) => (
  <button
    type="button"
    className="btn second slim"
    aria-label={name}
    aria-pressed={pressed}
    title={name}
    // The keyboard stays with the game.
    onMouseDown={(event) => event.preventDefault()}
    onClick={press}
  >
    {children}
    <span>{name}</span>
  </button>
);
