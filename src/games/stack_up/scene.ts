import { FIELD, GROUND, replay, STEP, type Crate, type Dropped } from './rules.ts';

/** How tall a crate is, in steps, as every height here is. */
export const TALL = 34;
/** How deep the road is that they stand on. */
export const ROAD = 56;

/** A crate as it is drawn: `tape` is the middle of the whole one it was cut from. */
export interface Drawn extends Crate {
  tape: number;
}
export const whole = ({ x, w }: Crate): Drawn => ({ x, w, tape: x + w / 2 });
/** A crate as it lies once it was dropped. */
export const laid = ({ stack: { top }, fell, perfect }: Dropped): Drawn =>
  perfect ? whole(top) : { ...top, tape: fell.x + fell.w / 2 };
/** All the crates of a round that is over, from the one on the ground up. */
export const stackOf = (seed: number, drops: readonly number[]): Drawn[] => {
  const { stack, all } = replay(seed, drops);
  // The last missed, unless there were as many as there can be.
  return [whole(GROUND), ...all.slice(0, stack.height).map(laid)];
};

/** What part of the world is drawn, and how large. */
export interface View {
  /** Of the canvas, in pixels. */
  width: number;
  height: number;
  /** Pixels for each step. */
  scale: number;
  /** How high the foot of it is over the road's. */
  up: number;
}
/** Where a place across is, in pixels. */
export const across = ({ width, scale }: View, x: number) =>
  width / 2 + ((x - FIELD / 2) / STEP) * scale;
/** Where a height over the road is. */
export const down = ({ height, scale, up }: View, high: number) =>
  height - (ROAD + high - up) * scale;

/** The sky from the road up, each color so far over the one before it. */
const SKY = ['#7fcdf0', '#4f8fe0', '#5a63cf', '#3b2f86', '#1c1a4a'];
const APART = 480;
/** Where stars begin to show. */
const DUSK = 1.9 * APART;
/** Where clouds end. */
const CLOUDY = 3.2 * APART;

type Canvas = CanvasRenderingContext2D;
function box(c: Canvas, x: number, y: number, w: number, h: number, r: number, color: string) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = color;
  c.fill();
}
function round(c: Canvas, x: number, y: number, r: number, color: string) {
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.fillStyle = color;
  c.fill();
}
/** A number from 0 to 1 for each `i`, the same each time and nowhere near the one before it. */
const scatter = (i: number) => (i * 0.61803398875) % 1;

/** The sky behind everything, from the day to space, with the road at its foot. */
export function drawSky(c: Canvas, view: View) {
  const { width, height, scale } = view;
  const sky = c.createLinearGradient(0, down(view, 0), 0, down(view, APART * (SKY.length - 1)));
  SKY.forEach((color, i) => sky.addColorStop(i / (SKY.length - 1), color));
  c.fillStyle = sky;
  c.fillRect(0, 0, width, height);

  // Stars are so far off that they hardly move.
  for (let i = 0; i < width / 9; i++) {
    const y = (scatter(i * 7 + 3) * height + view.up * scale * 0.06) % height;
    const high = (height - y) / scale - ROAD + view.up;
    if (high < DUSK) continue;
    c.globalAlpha = Math.min(1, (high - DUSK) / APART);
    round(c, scatter(i) * width, y, 0.6 + 1.1 * scatter(i * 3 + 1), '#fff');
  }

  // Clouds are nearer, but not as near as the crates.
  const size = Math.max(scale, 0.45);
  const far = (420 * size) / scale / 4;
  const beside = Math.ceil(width / (380 * size));
  c.globalAlpha = 0.85;
  for (let i = 0; ; i++) {
    const high = 150 + i * far;
    if (high > CLOUDY) break;
    const y = height - (high - view.up * 0.6) * scale;
    const x = ((i % beside) + scatter(i + 1)) * (width / beside) - 48 * size;
    const s = size * (0.7 + 0.6 * scatter(i * 5 + 2));
    if (y < -40 * s || y > height + 40 * s) continue;
    box(c, x, y, 96 * s, 24 * s, 12 * s, '#fff');
    round(c, x + 34 * s, y + 2 * s, 18 * s, '#fff');
    round(c, x + 60 * s, y + 4 * s, 13 * s, '#fff');
  }
  c.globalAlpha = 1;

  const road = down(view, 0);
  if (road > height) return;
  c.fillStyle = '#4d5870';
  c.fillRect(0, road, width, height - road);
  c.fillStyle = '#6b7892';
  c.fillRect(0, road, width, 6 * scale);
  for (let x = (across(view, FIELD / 2) % (48 * scale)) - 40 * scale; x < width; x += 48 * scale)
    box(c, x, road + 26 * scale, 26 * scale, 5 * scale, 2 * scale, '#ffd23f');
}

/** A crate whose foot is so `high`: the `i`th, as every other one is darker. */
export function drawCrate(c: Canvas, view: View, crate: Drawn, high: number, i: number) {
  const { scale } = view;
  const [x, w, y, h] = [
    across(view, crate.x),
    (crate.w / STEP) * scale,
    down(view, high + TALL),
    TALL * scale,
  ];
  if (y > view.height || y + h < 0) return;
  const tape = across(view, crate.tape);
  box(c, x, y, w, h, Math.min(3 * scale, w / 2), i % 2 ? '#d79f63' : '#cb9154');
  c.save();
  c.clip();
  c.fillStyle = '#efc893';
  c.fillRect(tape - 15 * scale, y, 30 * scale, h);
  box(c, tape - 72 * scale, y + 12 * scale, 34 * scale, 14 * scale, 2 * scale, '#fff4e2');
  c.fillStyle = '#ffffff38';
  c.fillRect(x, y, w, 3 * scale);
  // Where it stands on the next.
  c.fillStyle = '#7a4a1230';
  c.fillRect(x, y + h - 1.5 * scale, w, 1.5 * scale);
  c.restore();
}

/** Has a canvas as many pixels as the screen has for it, and says how large it is. */
export function fitted(canvas: HTMLCanvasElement) {
  const { width, height } = canvas.getBoundingClientRect();
  const sharp = Math.min(devicePixelRatio, 3);
  canvas.width = Math.round(width * sharp);
  canvas.height = Math.round(height * sharp);
  const c = canvas.getContext('2d')!;
  c.setTransform(sharp, 0, 0, sharp, 0, 0);
  return { c, width, height };
}
