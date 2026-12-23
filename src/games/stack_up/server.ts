import type { Anytime } from '../anytime.ts';
import { Refused } from '../refused.ts';
import { begin, drop, MOST } from './rules.ts';

/** More than anyone scores by hand. */
const HUMAN = 300;
/** No round goes on so long, and what is sent of one has no longer numbers than these. */
const LONGEST = 999_999_999;

/** Drops each crate again when the player did. */
export const stackUp: Anytime = (seed, { drops }) => {
  if (!Array.isArray(drops) || drops.length > MOST) throw new Refused('invalid');
  let stack = begin(seed);
  for (const at of drops as unknown[]) {
    const isNext =
      Number.isInteger(at) && (at as number) >= stack.since && (at as number) <= LONGEST;
    if (stack.over || !isNext) throw new Refused('invalid');
    ({ stack } = drop(stack, at as number));
  }
  if (!stack.over) throw new Refused('invalid');
  return { points: stack.points, lasted: stack.since, machine: stack.points > HUMAN };
};
