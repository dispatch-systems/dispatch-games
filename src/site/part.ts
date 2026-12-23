const isReachable = () =>
  fetch('/', { method: 'HEAD', cache: 'no-store' }).then(
    ({ ok }) => ok,
    () => false,
  );

/** Loads a part of the site someone opens. A page open since before the site last changed asks for
 * parts it no longer has, and Safari never asks twice for one that didn't come. Loaded again the
 * page has them all. Without a connection there would be no page left, so then it says so. */
export async function part<Part>(load: () => Promise<Part>): Promise<Part> {
  const { pathname } = location;
  try {
    return await load();
  } catch (failure) {
    // The browser keeps this with the page's address, where it may keep nothing else.
    const { reloaded = 0 } = (history.state ?? {}) as { reloaded?: number };
    if (Date.now() - reloaded < 60_000 || !(await isReachable())) throw failure;
    // They have gone on to another page by now.
    if (location.pathname !== pathname) throw failure;
    history.replaceState({ ...history.state, reloaded: Date.now() }, '');
    location.reload();
    return new Promise<never>(() => undefined);
  }
}
