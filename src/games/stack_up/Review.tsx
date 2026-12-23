import { useLayoutEffect, useRef } from 'react';
import type { Played } from '../screens.ts';
import type { Drops } from './game.ts';
import { drawCrate, drawSky, fitted, ROAD, stackOf, TALL } from './scene.ts';

/** The whole stack, from the road to its top. */
export function Review({ round: { seed, sent } }: { round: Played<Drops> }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const crates = stackOf(seed, sent.drops);
    const draw = () => {
      const { c, width, height } = fitted(canvas.current!);
      const tall = ROAD + (crates.length + 2) * TALL;
      const view = { width, height, up: 0, scale: Math.min(width / 300, height / tall, 1.6) };
      drawSky(c, view);
      crates.forEach((crate, i) => drawCrate(c, view, crate, i * TALL, i));
    };
    const observer = new ResizeObserver(draw);
    observer.observe(canvas.current!);
    return () => observer.disconnect();
  }, [seed, sent]);
  return (
    <div className="stack-up" role="img" aria-label="The stack">
      <canvas ref={canvas} />
    </div>
  );
}
