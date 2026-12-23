import { useEffect, useEffectEvent, useLayoutEffect, useRef, type ComponentProps } from 'react';
import type { AnytimeScreens } from '../screens.ts';
import { Game, type Drops } from './game.ts';

/** A round, played by a tap, a click, Space or the down arrow anywhere on it. */
export function Play({
  seed,
  best,
  covered,
  end,
  finish,
}: ComponentProps<AnytimeScreens<Drops>['Play']>) {
  const root = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game>(undefined);
  const onEnd = useEffectEvent(end);
  const onFinish = useEffectEvent(finish);
  const make = useEffectEvent(
    () => new Game(canvas.current!, { best, end: onEnd, finish: onFinish }),
  );
  useLayoutEffect(() => {
    const made = (game.current = make());
    const observer = new ResizeObserver(() => made.fit());
    observer.observe(canvas.current!);
    return () => {
      observer.disconnect();
      made.stop();
    };
  }, []);
  useLayoutEffect(() => {
    if (seed !== undefined) game.current!.deal(seed);
  }, [seed]);
  useEffect(() => {
    const run = () => game.current!.run(!covered && !document.hidden);
    run();
    // The keyboard comes back from what was over it.
    if (!covered) root.current!.focus({ preventScroll: true });
    document.addEventListener('visibilitychange', run);
    return () => document.removeEventListener('visibilitychange', run);
  }, [covered]);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (covered || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== ' ' && event.key !== 'ArrowDown') return;
    // One of the page's own buttons is pressed by it.
    if (event.key === ' ' && event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    if (!event.repeat) game.current!.press(event.timeStamp);
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event);
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  return (
    <div
      ref={root}
      className="stack-up"
      role="application"
      aria-label="Stack Up"
      tabIndex={0}
      onPointerDown={(event) => {
        if (!event.button) game.current!.press(event.timeStamp);
      }}
    >
      <canvas ref={canvas} />
    </div>
  );
}
