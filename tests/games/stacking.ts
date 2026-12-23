import { begin, drop, sliding, type Stack } from '../../src/games/stack_up/rules.ts';

/** When the next crate is over the last, `off` thousandths of a step from it or less far. */
export function over(stack: Stack, off = 0) {
  const from = (at: number) => sliding(stack, at).x - stack.top.x;
  let at = stack.since;
  while (Math.abs(from(at) - off) > 500) at++;
  return at;
}

/** When to drop each crate of a round: one for each of `offs`, and one that misses. */
export function dropsOf(seed: number, offs: number[]) {
  let stack = begin(seed);
  const drops = offs.map((off) => {
    const at = over(stack, off);
    ({ stack } = drop(stack, at));
    return at;
  });
  // It is nowhere near the others as it begins.
  return [...drops, stack.since];
}
