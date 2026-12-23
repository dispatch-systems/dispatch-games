/** Something this browser remembers, or nothing where it can't. */
export function recall<Value>(name: string): Value | undefined {
  try {
    const kept = localStorage.getItem(name);
    return kept === null ? undefined : (JSON.parse(kept) as Value);
  } catch {
    return undefined;
  }
}

/** Has this browser remember something, or forget it. */
export function keep(name: string, value: unknown) {
  try {
    if (value === undefined) localStorage.removeItem(name);
    else localStorage.setItem(name, JSON.stringify(value));
  } catch {
    // It is remembered while the page is open.
  }
}
