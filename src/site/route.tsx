import { startTransition, useEffect, useState, type ComponentProps, type MouseEvent } from 'react';

const moved = new EventTarget();

/** The page's address, as its parts. The page before stays up until the next is loaded. */
export function usePath() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const change = () => startTransition(() => setPath(location.pathname));
    addEventListener('popstate', change);
    moved.addEventListener('moved', change);
    return () => {
      removeEventListener('popstate', change);
      moved.removeEventListener('moved', change);
    };
  }, []);
  return path.split('/').filter(Boolean);
}

/** Goes to another page of the site, `instead` of this one where Back shouldn't come here. */
export function go(to: string, { instead = false } = {}) {
  if (to === location.pathname) return;
  if (instead) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  scrollTo(0, 0);
  moved.dispatchEvent(new Event('moved'));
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

/** In place of a page that isn't for whoever is here. */
export function Elsewhere({ to }: { to: string }) {
  useEffect(() => go(to, { instead: true }), [to]);
  return null;
}
