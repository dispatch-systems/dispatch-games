import { useEffect, useState } from 'react';
import { keep, recall } from './kept.ts';

/** What someone has said so far in steps that send them to their email and back. The tab remembers
 * it, as a phone may load the page again when they come back to it. */
export type Draft<Said> = Partial<Said> & {
  /** They got through the steps before, and have said nothing since. */
  done?: boolean;
};

export function useDraft<Said extends object>(steps: string) {
  const [said, setSaid] = useState<Draft<Said>>(() => recall(steps, 'tab') ?? {});
  useEffect(() => keep(steps, said, 'tab'), [steps, said]);
  const say = (more: Partial<Said>) =>
    setSaid((before) => ({ ...before, ...more, done: undefined }));
  return [said, say] as const;
}

/** Forgets it, once they are through. */
export const endDraft = (steps: string) => keep(steps, { done: true }, 'tab');
