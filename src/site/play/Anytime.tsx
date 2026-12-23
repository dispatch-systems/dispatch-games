import { CircleHelp, Share2 } from 'lucide-react';
import { use, useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import { GAMES, type Game } from '../../games/index.ts';
import type { AnytimeScreens, Played } from '../../games/screens.ts';
import { keep, recall } from '../kept.ts';
import { num } from '../say.ts';
import { beat, useToday } from '../session.ts';
import { Page } from '../ui/Page.tsx';
import { Retry } from '../ui/Unreachable.tsx';
import { Guide, Tool, Top } from './Play.tsx';
import { Places } from './Result.tsx';
import { keepRound, settle, start, type Settled } from './rounds.ts';
import { screensOf } from './screens.ts';
import { ShareSheet } from './ShareSheet.tsx';
import './anytime.css';

/** A round that is over, and what the API made of it once it has said. */
interface Over {
  round: Played<object>;
  isBest: boolean;
  came?: Settled['came'];
}

/** The rounds of a game, one after another. The API answers for each with the next. */
function useRounds(game: string) {
  const { me, bests } = useToday();
  const best = bests[game] ?? 0;
  /** What the round being played is made from, or the next once that is here. */
  const [seed, setSeed] = useState<number>();
  const [over, setOver] = useState<Over>();
  const [failed, setFailed] = useState(false);
  const asking = useRef<Promise<boolean>>(undefined);

  /** Has the API answer for the last round, where it hasn't, and give the next. Says whether it
   * did. */
  function ask() {
    asking.current ??= (async () => {
      setFailed(false);
      try {
        const settled = await settle(game, me.id);
        const came = settled?.came;
        setOver((last) => (last && last.round.seed === settled?.seed ? { ...last, came } : last));
        const next = came && came !== 'refused' ? came : await start(game);
        setSeed(next.seed);
        return true;
      } catch {
        setFailed(true);
        return false;
      } finally {
        asking.current = undefined;
      }
    })();
    return asking.current;
  }

  // Someone may have played on another phone or tab since they left this one.
  const look = useEffectEvent(() => {
    if (!document.hidden) void ask();
  });
  useEffect(() => {
    const back = () => look();
    back();
    document.addEventListener('visibilitychange', back);
    addEventListener('online', back);
    return () => {
      document.removeEventListener('visibilitychange', back);
      removeEventListener('online', back);
    };
  }, []);

  function end(round: Played<object>) {
    keepRound(game, me.id, round);
    setOver({ round, isBest: round.points > best });
    beat(game, round.points);
    // What is being asked by now may not have it.
    void Promise.resolve(asking.current).then(ask);
  }
  /** Goes on to the next round, once it is here. */
  async function again() {
    if (seed === over!.round.seed && !(await ask())) return;
    setOver(undefined);
  }
  return { best, seed, over, failed, ask, end, again };
}

/** The page of a game that is played at any time. */
export default function Anytime({ id }: { id: string }) {
  const game = GAMES.find((each) => each.id === id)!;
  const { Play, Review, HowToPlay, share } = use(screensOf<AnytimeScreens<object>>(id));
  const { best, seed, over, failed, ask, end, again } = useRounds(id);
  /** The round whose end has been seen. */
  const [seen, setSeen] = useState<Played<object>>();
  // How to play shows by itself to someone who never has.
  const isNew = !best && !recall(`guided ${id}`);
  const [open, setOpen] = useState<'guide' | 'share' | undefined>(isNew ? 'guide' : undefined);
  const close = () => {
    if (open === 'guide') keep(`guided ${id}`, true);
    setOpen(undefined);
  };

  const shown = over && over.round === seen ? over : undefined;
  return (
    <Page at="/" className="play">
      <Top game={game}>
        <Tool name="How to play" press={() => setOpen('guide')}>
          <CircleHelp size={18} />
        </Tool>
      </Top>
      {shown ? (
        <div className="over">
          <section className="review whole">
            <Review round={shown.round} />
          </section>
          <Came
            game={game}
            over={shown}
            best={best}
            failed={failed}
            again={again}
            share={() => setOpen('share')}
          />
        </div>
      ) : (
        <div className="room">
          <div className="stage">
            {failed && seed === undefined ? (
              <Retry again={() => void ask()} />
            ) : (
              <Play
                seed={seed}
                best={best}
                covered={!!open}
                end={end}
                finish={() => setSeen(over!.round)}
              />
            )}
          </div>
        </div>
      )}
      <p className="said" role="status">
        {shown && `Score ${num(shown.round.points)}${shown.isBest ? ', new best' : ''}`}
      </p>
      {open === 'guide' && (
        <Guide close={close} playing={!shown}>
          <HowToPlay />
        </Guide>
      )}
      {open === 'share' && shown && (
        <ShareSheet game={game} shared={share(shown.round, best)} close={close} />
      )}
    </Page>
  );
}

/** The longest after a round's end that a press may still be meant for it, in milliseconds. */
const EARLY = 300;

/** What a round came to. */
function Came({
  game,
  over: { round, isBest, came },
  best,
  failed,
  again,
  share,
}: {
  game: Game;
  over: Over;
  best: number;
  failed: boolean;
  again: () => Promise<void>;
  share: () => void;
}) {
  const next = useRef<HTMLButtonElement>(null);
  const since = useRef(0);
  const [busy, setBusy] = useState(false);
  useLayoutEffect(() => {
    since.current = performance.now();
    next.current!.focus({ preventScroll: true });
  }, []);
  const refused = came === 'refused';
  return (
    <section className="result" aria-label={`${game.name} result`}>
      <p>
        <b>{num(round.points)}</b>
        {isBest && !refused ? 'New best' : best > 0 && `Best ${num(best)}`}
      </p>
      {(failed || refused) && (
        <strong className="error" role="alert">
          {refused ? 'This round didn’t count.' : 'Couldn’t connect. Try again.'}
        </strong>
      )}
      <dl className="facts-list">
        <Places of={refused ? { rank: null, places: null } : came} />
      </dl>
      <button
        ref={next}
        type="button"
        className="btn"
        aria-busy={busy}
        onClick={({ timeStamp }) => {
          if (busy || timeStamp - since.current < EARLY) return;
          setBusy(true);
          void again().finally(() => setBusy(false));
        }}
      >
        Play again
      </button>
      <button type="button" className="btn second" onClick={share}>
        <Share2 size={18} />
        Share
      </button>
    </section>
  );
}
