import type { Played } from '../screens.ts';
import { begin, drop, GROUND, sliding, STEP, type Stack } from './rules.ts';
import {
  across,
  down,
  drawCrate,
  drawSky,
  fitted,
  laid,
  ROAD,
  TALL,
  whole,
  type Drawn,
  type View,
} from './scene.ts';

export interface Drops {
  drops: number[];
}

/** How long the last crate is seen to fall, in milliseconds. */
const ENDING = 700;
/** How long the next takes to come into sight, and what is said of a drop to go. */
const COMING = 140;
const SAID = 700;
const RING = 400;
/** How much of the height is left over the crate that slides. */
const ABOVE = 0.45;

/** What was cut off, or missed. */
interface Bit extends Drawn {
  high: number;
  since: number;
  /** Which way it leaves the stack. */
  side: number;
  i: number;
}

/** A round as it is played on a canvas. Times are the page's own, as its events have them. The
 * crates go by the round's, which stands still while it is paused. */
export class Game {
  readonly #canvas: HTMLCanvasElement;
  readonly #best: number;
  readonly #end: (round: Played<Drops>) => void;
  readonly #finish: () => void;
  /** Without what moves only for the look of it. */
  readonly #still: boolean;
  #c!: CanvasRenderingContext2D;
  #view: View = { width: 0, height: 0, scale: 1, up: 0 };

  #stack?: Stack;
  #crates: Drawn[] = [whole(GROUND)];
  #drops: number[] = [];
  #bits: Bit[] = [];
  /** The last perfect drop, and when it was. */
  #perfect?: { since: number; at: number };

  /** How long the round has run, and since when it does, where it isn't paused. */
  #ran = 0;
  #since?: number;
  #frame = 0;
  #drawn = 0;
  #ending?: ReturnType<typeof setTimeout>;

  constructor(
    canvas: HTMLCanvasElement,
    given: { best: number; end: (round: Played<Drops>) => void; finish: () => void },
  ) {
    this.#canvas = canvas;
    this.#best = given.best;
    this.#end = given.end;
    this.#finish = given.finish;
    this.#still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.fit();
  }

  /** Begins the round, unless one is under way. */
  deal(seed: number) {
    if (this.#drops.length || this.#stack?.seed === seed) return;
    this.#stack = begin(seed);
    this.#ran = 0;
    if (this.#since !== undefined) this.#since = performance.now();
    this.#wake();
  }

  /** Has the crates slide, or stand still. */
  run(runs: boolean) {
    const now = performance.now();
    if (runs === (this.#since !== undefined)) return;
    if (!runs) this.#ran += now - this.#since!;
    this.#since = runs ? now : undefined;
    this.#wake();
  }

  /** The round's time at one of the page's, in whole milliseconds, and never before the last drop. */
  #at(now: number) {
    const ran = this.#ran + (this.#since === undefined ? 0 : now - this.#since);
    return Math.max(this.#stack?.since ?? 0, Math.floor(ran));
  }

  /** Lets the crate go where it was when it was pressed, and draws that at once. */
  press(when: number) {
    const stack = this.#stack;
    if (!stack || stack.over || this.#since === undefined) return;
    const at = this.#at(when);
    const dropped = drop(stack, at);
    const { stack: next, fell, perfect } = dropped;
    const high = (stack.height + 1) * TALL;
    const now = performance.now();
    this.#stack = next;
    this.#drops.push(at);
    const missed = next.height === stack.height;
    if (!missed) this.#crates.push(laid(dropped));
    if (perfect) this.#perfect = { since: now, at: next.height };
    else {
      const side = Math.sign(fell.x - stack.top.x);
      const cut = missed ? fell.w : fell.w - next.top.w;
      const x = side > 0 ? fell.x + fell.w - cut : fell.x;
      this.#bits.push({
        x,
        w: cut,
        tape: fell.x + fell.w / 2,
        high,
        side,
        since: now,
        i: next.height,
      });
    }
    if (next.over) {
      this.#end({ seed: next.seed, sent: { drops: this.#drops }, points: next.points });
      this.#ending = setTimeout(this.#finish, ENDING);
    }
    this.#draw(now);
    this.#wake();
  }

  /** Sizes it by the room there is. */
  fit() {
    const { c, width, height } = fitted(this.#canvas);
    this.#c = c;
    this.#view = { ...this.#view, width, height, scale: Math.min(width / 360, height / 560) };
    this.#view.up = this.#aim();
    this.#draw(performance.now());
  }

  stop() {
    cancelAnimationFrame(this.#frame);
    clearTimeout(this.#ending);
  }

  /** How high the view is to be, for the crate that slides to be in the middle of it. */
  #aim() {
    const { height, scale } = this.#view;
    const top = (this.#crates.length + 1) * TALL;
    return Math.max(0, top + ROAD - (1 - ABOVE) * (height / scale));
  }

  #wake() {
    cancelAnimationFrame(this.#frame);
    this.#drawn = performance.now();
    const step = (now: number) => {
      const passed = Math.min(100, Math.max(0, now - this.#drawn));
      const [aim, view] = [this.#aim(), this.#view];
      const left = (aim - view.up) * Math.exp(-passed * 0.007);
      view.up = this.#still || Math.abs(left) < 0.05 ? aim : aim - left;
      this.#draw(now);
      this.#drawn = now;
      const isMoving = view.up !== aim || this.#bits.length > 0 || !!this.#perfect;
      if (this.#since !== undefined || isMoving) this.#frame = requestAnimationFrame(step);
    };
    this.#frame = requestAnimationFrame(step);
  }

  #draw(now: number) {
    const [c, view, stack] = [this.#c, this.#view, this.#stack];
    const { width } = view;
    drawSky(c, view);
    this.#crates.forEach((crate, i) => drawCrate(c, view, crate, i * TALL, i));
    this.#drawBits(now);
    if (stack && !stack.over) {
      const at = this.#at(now);
      if (!this.#still) c.globalAlpha = Math.min(1, (at - stack.since) / COMING);
      const next = stack.height + 1;
      drawCrate(c, view, whole(sliding(stack, at)), next * TALL, next);
      c.globalAlpha = 1;
    }
    this.#drawPerfect(now);

    const points = stack?.points ?? 0;
    const best = Math.max(this.#best, points);
    const edge = width < 600 ? 18 : 30;
    this.#say(String(points), edge, edge + 34, 46, 'left');
    if (!best) return;
    this.#say('Best', width - edge, edge + 10, 15, 'right');
    this.#say(String(best), width - edge, edge + 32, 21, 'right');
  }

  #drawBits(now: number) {
    const [c, view] = [this.#c, this.#view];
    // Without motion the one that missed stays where it was let go, and nothing else is shown.
    if (this.#still) {
      const missed = this.#stack?.over && this.#bits.at(-1);
      if (missed) drawCrate(c, view, missed, missed.high, missed.i);
      this.#bits = missed ? [missed] : [];
      return;
    }
    this.#bits = this.#bits.filter((bit) => {
      const s = Math.max(0, now - bit.since) / 1000;
      const high = bit.high - 550 * s * s;
      const y = down(view, high + TALL / 2);
      if (y > view.height + 200 * view.scale) return false;
      const x = across(view, bit.x + bit.w / 2);
      c.save();
      c.translate(x + bit.side * 60 * s * view.scale, y);
      c.rotate(bit.side * 1.6 * s);
      c.translate(-x, -y);
      drawCrate(c, view, bit, high, bit.i);
      c.restore();
      return true;
    });
  }

  #drawPerfect(now: number) {
    const perfect = this.#perfect;
    if (!perfect) return;
    const [c, view] = [this.#c, this.#view];
    const { scale } = view;
    const passed = Math.max(0, now - perfect.since);
    if (passed > SAID) {
      this.#perfect = undefined;
      return;
    }
    const crate = this.#crates[perfect.at]!;
    const y = down(view, (perfect.at + 1) * TALL);
    if (passed < RING) {
      const grown = this.#still ? 0 : (passed / RING) * 14 * scale;
      c.globalAlpha = 1 - passed / RING;
      c.lineWidth = 3 * scale;
      c.strokeStyle = '#fff';
      c.beginPath();
      c.roundRect(
        across(view, crate.x) - grown,
        y - grown * 0.6,
        (crate.w / STEP) * scale + 2 * grown,
        TALL * scale + 1.2 * grown,
        5 * scale,
      );
      c.stroke();
    }
    c.globalAlpha = 1 - (passed / SAID) ** 2;
    const rise = this.#still ? 0 : (24 * scale * passed) / SAID;
    this.#say('Perfect', across(view, crate.x + crate.w / 2), y - 52 * scale - rise, 21 * scale);
    c.globalAlpha = 1;
  }

  #say(text: string, x: number, y: number, size: number, align: CanvasTextAlign = 'center') {
    const c = this.#c;
    c.font = `800 ${size}px "Bricolage Grotesque", sans-serif`;
    c.textAlign = align;
    c.fillStyle = '#fff';
    // It is on a light sky at first.
    c.shadowColor = '#14213d73';
    c.shadowBlur = 0.2 * size;
    c.fillText(text, x, y);
    c.shadowColor = 'transparent';
  }
}
