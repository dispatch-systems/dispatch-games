import { useSyncExternalStore, type ComponentProps, type MouseEvent } from 'react';

const watching = new Set<() => void>();
function watch(changed: () => void) {
  watching.add(changed);
  addEventListener('popstate', changed);
  return () => {
    watching.delete(changed);
    removeEventListener('popstate', changed);
  };
}

/** The page's address, as its parts. */
export const usePath = () =>
  useSyncExternalStore(watch, () => location.pathname)
    .split('/')
    .filter(Boolean);

/** Goes to another page of the site, `instead` of this one where Back shouldn't come here. */
export function go(to: string, { instead = false } = {}) {
  if (to === location.pathname) return;
  if (instead) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  scrollTo(0, 0);
  for (const changed of watching) changed();
}

/** A link to another page of the site. */
export function Link({ to, ...rest }: { to: string } & ComponentProps<'a'>) {
  const follow = (event: MouseEvent) => {
    // Opened in a new tab or window, it is the browser's to follow.
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    go(to);
  };
  return <a {...rest} href={to} onClick={follow} />;
}
