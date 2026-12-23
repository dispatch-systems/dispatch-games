import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useState,
  type ComponentProps,
  type MouseEvent,
} from 'react';
import { isFramed, tellStep, whenSent } from './frame.ts';

const moved = new EventTarget();
/** Whether the page on its way is new, not one the browser went back to and puts where it was. */
let fresh = false;
/** How far down each page was when it was left. In a frame the browser doesn't put it back there. */
const left = new Map<string, number>();

/** The page's address, as its parts. The page before stays up until the next is loaded. */
export function usePath() {
  const [path, setPath] = useState(location.pathname);
  // Before any effect of the page itself, which may go elsewhere as soon as it shows.
  useLayoutEffect(() => {
    // `styles.css` shows that the next is on its way, where that takes long enough to be noticed.
    const say = (isOnItsWay: boolean) =>
      document.documentElement.toggleAttribute('data-going', isOnItsWay);
    const change = () => {
      say(location.pathname !== path);
      startTransition(() => setPath(location.pathname));
    };
    const back = () => {
      fresh = false;
      change();
    };
    addEventListener('popstate', back);
    moved.addEventListener('moved', change);
    return () => {
      say(false);
      removeEventListener('popstate', back);
      moved.removeEventListener('moved', change);
    };
  }, [path]);
  // Not before, which would show the top of the one it leaves.
  useLayoutEffect(() => {
    if (fresh) scrollTo(0, 0);
    else if (isFramed) scrollTo(0, left.get(path) ?? 0);
    fresh = false;
  }, [path]);
  return path.split('/').filter(Boolean);
}

/** The page of the site that the browser's Back leads to from this one. */
const cameFrom = () => (history.state as { from?: string } | null)?.from;

/** Puts another page in place of this one. */
function turn(to: string, isNew: boolean) {
  left.set(location.pathname, scrollY);
  history.replaceState(null, '', to);
  fresh = isNew;
  moved.dispatchEvent(new Event('moved'));
}
if (isFramed) whenSent((to) => turn(to, false));

/** Goes to another page of the site, `instead` of this one where Back shouldn't come here. */
export function go(to: string, { instead = false } = {}) {
  if (to === location.pathname) return;
  if (isFramed) {
    if (!instead) tellStep(to);
    return turn(to, true);
  }
  if (instead) history.replaceState({ from: cameFrom() }, '', to);
  else history.pushState({ from: location.pathname }, '', to);
  fresh = true;
  moved.dispatchEvent(new Event('moved'));
}

/** Goes to the page before this one, which the browser's own Back then doesn't lead here from. */
function goBack(to: string) {
  if (isFramed) {
    tellStep(to, true);
    turn(to, false);
  } else if (cameFrom() === to) history.back();
  else go(to, { instead: true });
}

/** A link to another page of the site, or `back` to the one before this. */
export function Link({ to, back, ...rest }: { to: string; back?: boolean } & ComponentProps<'a'>) {
  const follow = (event: MouseEvent) => {
    // Opened in a new tab or window, it is the browser's to follow.
    if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    (back ? goBack : go)(to);
  };
  return <a {...rest} href={to} onClick={follow} />;
}

/** In place of a page that isn't for whoever is here. */
export function Elsewhere({ to }: { to: string }) {
  useEffect(() => go(to, { instead: true }), [to]);
  return null;
}
