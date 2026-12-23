import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useState,
  type ComponentProps,
  type MouseEvent,
} from 'react';

const moved = new EventTarget();
/** Whether the page on its way is new, not one the browser went back to and puts where it was. */
let fresh = false;

/** The page's address, as its parts. The page before stays up until the next is loaded. */
export function usePath() {
  const [path, setPath] = useState(location.pathname);
  // Before any effect of the page itself, which may go elsewhere as soon as it shows.
  useLayoutEffect(() => {
    const change = () => startTransition(() => setPath(location.pathname));
    const back = () => {
      fresh = false;
      change();
    };
    addEventListener('popstate', back);
    moved.addEventListener('moved', change);
    return () => {
      removeEventListener('popstate', back);
      moved.removeEventListener('moved', change);
    };
  }, []);
  // Not before, which would show the top of the one it leaves.
  useLayoutEffect(() => {
    if (fresh) scrollTo(0, 0);
    fresh = false;
  }, [path]);
  return path.split('/').filter(Boolean);
}

/** Goes to another page of the site, `instead` of this one where Back shouldn't come here. */
export function go(to: string, { instead = false } = {}) {
  if (to === location.pathname) return;
  if (instead) history.replaceState(null, '', to);
  else history.pushState(null, '', to);
  fresh = true;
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
