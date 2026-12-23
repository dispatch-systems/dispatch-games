import { Fragment, lazy, useEffect, type ComponentType } from 'react';
import { addressOf, GAMES } from '../games/index.ts';
import { Play } from './play/Play.tsx';
import { loadScreens } from './play/screens.ts';
import { Boards } from './pages/Boards.tsx';
import { Front } from './pages/Front.tsx';
import { Home, nextOf } from './pages/Home.tsx';
import { Join } from './pages/Join.tsx';
import { Removed } from './pages/Removed.tsx';
import { Reset } from './pages/Reset.tsx';
import { SignIn } from './pages/SignIn.tsx';
import { Forgot } from './pages/Forgot.tsx';
import { part } from './part.ts';
import { Elsewhere, usePath } from './route.tsx';
import { reload, useSession, whose } from './session.ts';
import { Unreachable } from './ui/Unreachable.tsx';

/** Pages that few open first, each loaded on its own once the first is up. */
const LATER = {
  players: () => import('./pages/Players.tsx'),
  profile: () => import('./pages/Profile.tsx'),
  poster: () => import('./pages/Poster.tsx'),
  claim: () => import('./pages/Claim.tsx'),
};
const Admin = lazy(() => part(() => import('./admin/Admin.tsx')));
const Claim = lazy(() => part(LATER.claim));

/** Loads one before it is opened. Where it can't, that is left for when it is. */
const ahead = (load: () => Promise<unknown>) => load().catch(() => undefined);
/** Does it once what was just drawn is on the screen. */
const afterPaint = (then: () => unknown) => void requestAnimationFrame(() => setTimeout(then));

/** The pages of whoever is signed in, by their addresses. */
const PAGES: Record<string, ComponentType> = {
  '': Home,
  leaderboards: Boards,
  players: lazy(() => part(LATER.players)),
  profile: lazy(() => part(LATER.profile)),
  poster: lazy(() => part(LATER.poster)),
};

const gameAt = (first: string) => GAMES.find((game) => addressOf(game) === `/${first}`);

/** The page of an address, for whoever is here. */
export function App() {
  const session = useSession();
  const [first = '', second] = usePath();
  const playing = session.is === 'player';
  const game = gameAt(first);
  useEffect(() => {
    // Loaded while someone signs in to play it. `early.ts` has asked for it where they are.
    if (game) void ahead(() => loadScreens(game.id));
  }, [game]);
  const next = playing ? nextOf(session.today)?.id : undefined;
  useEffect(() => {
    if (!playing) return;
    // So that going to one shows it at once: the likeliest first, and then all of them.
    afterPaint(async () => {
      if (next) await ahead(() => loadScreens(next));
      for (const { id } of GAMES) void ahead(() => loadScreens(id));
      for (const page of Object.values(LATER)) void ahead(page);
    });
  }, [playing, next]);

  if (first === 'admin') return <Admin />;
  if (first === 'claim') return <Claim />;
  if (first === 'r' && second) return <Reset key={second} token={second} />;
  if (second) return <Join key={second} code={first} invite={second} />;
  if (session.is === 'unknown') return session.failed && <Unreachable again={reload} />;
  if (session.is === 'removed') return <Removed me={session.me} />;
  if (session.is === 'nobody') {
    if (!first) return <Front />;
    if (first === 'forgot') return <Forgot />;
    // Any other address is a DSP's, or a page to come to once signed in.
    const own = first === 'sign-in' || first in PAGES || game;
    return <SignIn key={first} code={own ? undefined : first} />;
  }
  const Page = PAGES[first];
  return (
    // Nothing on a page is left there for someone else.
    <Fragment key={whose(session.today.me)}>
      {game ? <Play key={game.id} id={game.id} /> : Page ? <Page /> : <Elsewhere to="/" />}
    </Fragment>
  );
}
