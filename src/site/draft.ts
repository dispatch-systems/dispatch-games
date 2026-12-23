import { useEffect, useState } from 'react';
import { keep, recall } from './kept.ts';

/** What someone has said so far in steps that send them to their email and back. The tab remembers
 * it, as a phone may load the page again when they come back to it. */
export type Draft<Said> = Partial<Said> & {
  /** They got through the steps before, and have said nothing since. */
  done?: boolean;
};

type Steps = 'claim' | 'forgot';
/** Adds to it, or makes what is added of what was said before. */
export type Say<Said> = (more: Partial<Said> | ((before: Partial<Said>) => Partial<Said>)) => void;

export function useDraft<Said extends object>(steps: Steps) {
  const [said, setSaid] = useState<Draft<Said>>(() => recall(steps, 'tab') ?? {});
  useEffect(() => keep(steps, said, 'tab'), [steps, said]);
  const say: Say<Said> = (more) =>
    setSaid((before) => ({
      ...before,
      ...(typeof more === 'function' ? more(before) : more),
      done: undefined,
    }));
  return [said, say] as const;
}

/** Forgets it, once they are through. */
export const endDraft = (steps: Steps) => keep(steps, { done: true }, 'tab');
/** Forgets all of it, as it can hold what proves an address and the tab is someone else's now. */
export const forgetDrafts = () => {
  for (const steps of ['claim', 'forgot'] satisfies Steps[]) keep(steps, undefined, 'tab');
};
