/** How long a browser remembers something: until its tab is closed, or for as long as it can. */
export type For = 'tab' | 'ever';
const store = (long: For) => (long === 'tab' ? sessionStorage : localStorage);

/** Something this browser remembers, or nothing where it can't. */
export function recall<Value>(name: string, long: For = 'ever'): Value | undefined {
  try {
    const kept = store(long).getItem(name);
    return kept === null ? undefined : (JSON.parse(kept) as Value);
  } catch {
    return undefined;
  }
}

/** Has this browser remember something, or forget it. What it did before is forgotten first, as it
 * may be full. */
export function keep(name: string, value: unknown, long: For = 'ever') {
  try {
    store(long).removeItem(name);
    if (value !== undefined) store(long).setItem(name, JSON.stringify(value));
  } catch {
    // The page goes on without it.
  }
}

/** The player the browser may be signed in as, in all its tabs. The API's cookie says so, as a
 * browser can forget what a page has it remember long before it forgets that. */
export function signedInAs() {
  const id = /\bsigned-in=(\d+)/.exec(document.cookie)?.[1];
  return id === undefined ? undefined : Number(id);
}

export function forgetSignIn() {
  document.cookie = 'signed-in=; Path=/; Max-Age=0; Secure; SameSite=Lax';
}
