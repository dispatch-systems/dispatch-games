/** Something this browser remembers, or nothing where it can't. */
export function recall<Value>(name: string): Value | undefined {
  try {
    const kept = localStorage.getItem(name);
    return kept === null ? undefined : (JSON.parse(kept) as Value);
  } catch {
    return undefined;
  }
}

/** Has this browser remember something, or forget it. What it did before is forgotten first, as it
 * may be full. */
export function keep(name: string, value: unknown) {
  try {
    localStorage.removeItem(name);
    if (value !== undefined) localStorage.setItem(name, JSON.stringify(value));
  } catch {
    // The page goes on without it.
  }
}

/** Who was last shown in this browser, in any of its tabs. */
export const lastShown = () => recall<string>('shown');

/** Whether someone may be signed in here. The API's cookie says so, as a browser can forget what a
 * page has it remember long before it forgets that. */
export const isSignedIn = () => document.cookie.includes('signed-in=');
export function forgetSignIn() {
  document.cookie = 'signed-in=; Path=/; Max-Age=0; Secure; SameSite=Lax';
}
