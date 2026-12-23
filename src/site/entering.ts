import { useRef } from 'react';
import type { Today } from '../api.ts';
import { ask, Refusal } from './ask.ts';
import { enter } from './session.ts';

/** Lets someone in by what may work only once, such as a reset link. Where it did and its answer
 * was lost it is refused after that, and they sign in `by` what it made. */
export function useEntering() {
  const lost = useRef(false);
  return async (
    path: string,
    sent: object,
    by: Record<'code' | 'username' | 'password', string>,
  ) => {
    let day: Partial<Today>;
    try {
      day = await ask(path, sent);
    } catch (failure) {
      const isRefused = failure instanceof Refusal;
      if (!isRefused) lost.current = true;
      if (!isRefused || !lost.current) throw failure;
      day = await ask('/sign-in', by).catch((why: unknown) => {
        throw why instanceof Refusal ? failure : why;
      });
    }
    await enter(day);
  };
}
