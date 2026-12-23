import type { Played, Shared } from '../screens.ts';
import { card } from '../shared/card.ts';
import type { Drops } from './game.ts';
import { replay } from './rules.ts';
import { drawCrate, stackOf, TALL } from './scene.ts';

const many = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`;

export function share({ seed, sent: { drops }, points }: Played<Drops>, best: number): Shared {
  const { stack, all } = replay(seed, drops);
  const perfect = all.filter((each) => each.perfect).length;
  return {
    text: `📦 Stack Up  ·  ${many(points, 'point')}\n\n${many(stack.height, 'crate')}  ·  ${perfect} perfect\n🏆 Best ${best}`,
    draw(canvas) {
      const { c, box, label } = card(canvas);
      const [ink, dim] = ['#2b1a04', '#6b4509'];
      box(0, 0, 600, 400, 0, '#ffc63d');
      const crates = stackOf(seed, drops);
      // Its foot is at the card's, and its middle to the right.
      const scale = Math.min(1.15, 366 / (crates.length * TALL));
      c.save();
      c.translate(165, 56);
      crates.forEach((crate, i) =>
        drawCrate(c, { width: 600, height: 400, scale, up: 0 }, crate, i * TALL, i),
      );
      c.restore();
      label('Stack Up', 36, 62, 31, ink, 760, -1.4);
      label(String(points), 32, 216, 150, ink, 800, -8, 'left', 280);
      label(`${many(stack.height, 'crate')}, ${perfect} perfect`, 36, 330, 21, dim, 680, -0.6);
      label('Best ' + best, 36, 362, 21, dim, 680, -0.6);
    },
  };
}
