import { Fragment, lazy, useEffect, type ComponentType } from 'react';
import { addressOf, GAMES } from '../games/index.ts';
import { loadGame, loadPlay } from './play/screens.ts';
import { Front } from './pages/Front.tsx';
import { Home, nextOf } from './pages/Home.tsx';
import { Join } from './pages/Join.tsx';
import { SignIn } from './pages/SignIn.tsx';
import { isFramed, tellAt } from './frame.ts';
import { signedInAs } from './kept.ts';
import { afterPaint } from './paint.ts';
import { part } from './part.ts';
import { Elsewhere, usePath } from './route.tsx';
import { reload, useSession, whose } from './session.ts';
import { Unreachable } from './ui/Unreachable.tsx';

/** Pages that few open first, each loaded on its own once the first is up. */
const LATER = {
  play: loadPlay,
  boards: () => import('./pages/Boards.tsx'),
  players: () => import('./pages/Players.tsx'),
  profile: () => import('./pages/Profile.tsx'),
  poster: () => import('./pages/Poster.tsx'),
  claim: () => import('./pages/Claim.tsx'),
  invite: () => import('./pages/InviteTeam.tsx'),
  forgot: () => import('./pages/Forgot.tsx'),
  removed: () => import('./pages/Removed.tsx'),
  reset: () => import('./pages/Reset.tsx'),
  anytime: () => import('./play/Anytime.tsx'),
};
const Anytime = lazy(() => part(LATER.anytime));
const Admin = lazy(() => part(() => import('./admin/Admin.tsx')));
const Arrive = lazy(() => part(() => import('./pages/Arrive.tsx')));
const Claim = lazy(() => part(LATER.claim));
const Forgot = lazy(() => part(LATER.forgot));
const Play = lazy(() => part(LATER.play));
const Removed = lazy(() => part(LATER.removed));
const Reset = lazy(() => part(LATER.reset));

/** Loads one before it is opened. Where it can't, that is left for when it is. */
const ahead = (load: () => Promise<unknown>) => load().catch(() => undefined);
/** Loads all there is to go to, so that going there shows it at once: the likeliest game first. */
async function allAhead(next?: string) {
  if (next) await ahead(() => loadGame(next));
  for (const { id } of GAMES) void ahead(() => loadGame(id));
  for (const page of Object.values(LATER)) void ahead(page);
  // A round the API never answered for, as where the page was closed without a connection.
  const by = signedInAs();
  if (by)
    void ahead(async () => {
      const { settle } = await import('./play/rounds.ts');
      return Promise.all(GAMES.map(({ id }) => settle(id, by)));
    });
}

/** The pages of whoever is signed in, by their addresses. */
const PAGES: Record<string, ComponentType> = {
  '': Home,
  leaderboards: lazy(() => part(LATER.boards)),
  players: lazy(() => part(LATER.players)),
  profile: lazy(() => part(LATER.profile)),
  poster: lazy(() => part(LATER.poster)),
  invite: lazy(() => part(LATER.invite)),
};

const gameAt = (first: string) => GAMES.find((game) => addressOf(game) === `/${first}`);

/** The page of an address, for whoever is here. */
export function App() {
  const session = useSession();
  const path = usePath();
  const [first = '', second, third] = path;
  const playing = session.is === 'player';
  const game = gameAt(first);
  useEffect(() => {
    // Loaded while someone signs in to play it. `early.ts` has asked for it where they are.
    if (game) void ahead(() => loadGame(game.id));
  }, [game]);
  const at = path.join('/');
  const known = session.is !== 'unknown';
  useEffect(() => {
    if (isFramed && known) tellAt(playing && !!game);
  }, [at, known, playing, game]);
  const next = playing ? nextOf(session.today)?.id : undefined;
  useEffect(() => {
    if (playing) afterPaint(() => void allAhead(next));
  }, [playing, next]);
  // Whoever isn't on a link may have a DSP to claim, or a password to find.
  const entering = session.is === 'nobody' && !second;
  useEffect(() => {
    if (entering) afterPaint(() => void [LATER.claim, LATER.invite, LATER.forgot].map(ahead));
  }, [entering]);

  if (session.is === 'new') return <Arrive arrival={session.arrival} />;
  if (session.is === 'admin' && first !== 'admin') return <Elsewhere to="/admin" />;
  // A dashboard says who is there, so its pages are only those of whoever is signed in.
  if (first === 'admin' && (!isFramed || session.is === 'admin')) return <Admin />;
  if (first === 'claim' && !isFramed) return <Claim step={second} />;
  if (first === 'r' && second && !isFramed) return <Reset key={second} token={second} />;
  // An invite of the DSP they are at already leads Home, though it was replaced since.
  const isHere = playing && first.toUpperCase() === session.today.me.dsp.code;
  if (second && first !== 'forgot' && !isHere && !isFramed)
    return <Join key={second} code={first} invite={second} known={!!third} />;
  if (session.is === 'unknown') return session.failed && <Unreachable again={reload} />;
  if (session.is === 'removed') return <Removed me={session.me} />;
  if (session.is !== 'player') {
    if (!first) return <Front />;
    if (first === 'forgot') return <Forgot step={second} />;
    // Any other address is a DSP's, or a page to come to once signed in.
    const own = first === 'sign-in' || first in PAGES || game;
    return <SignIn key={first} code={own ? undefined : first} />;
  }
  const Page = PAGES[first];
  const Playing = game && game.id in session.today.bests ? Anytime : Play;
  return (
    // Nothing on a page is left there for someone else.
    <Fragment key={whose(session.today.me)}>
      {game ? <Playing key={game.id} id={game.id} /> : Page ? <Page /> : <Home />}
      {!game && !Page && <Elsewhere to="/" />}
    </Fragment>
  );
}
