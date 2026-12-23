import { useEffectEvent, useLayoutEffect, type RefObject } from 'react';

/** Goes on from the last move once what it set moving has come to rest. Without motion there is
 * nothing to wait for. */
export function useEnd(over: boolean, last: RefObject<Element | null>, finish: () => void) {
  const end = useEffectEvent(finish);
  useLayoutEffect(() => {
    if (!over) return;
    let here = true;
    const moving = last.current?.getAnimations({ subtree: true }) ?? [];
    void Promise.allSettled(moving.map(({ finished }) => finished)).then(() => here && end());
    return () => {
      here = false;
    };
  }, [over, last]);
}
