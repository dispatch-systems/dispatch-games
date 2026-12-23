/** Something nobody can guess, for a browser to hold. */
export const token = () =>
  btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace('=', '');

/** Letters and digits that aren't taken for each other. */
const CLEAR = '23456789abcdefghjkmnpqrstuvwxyz';

/** The same for a link, short enough to be read out. Each letter is one of 31. */
export function short(length: number) {
  let made = '';
  while (made.length < length) {
    // Above 247 the first few letters would come up more than the rest.
    const [roll] = crypto.getRandomValues(new Uint8Array(1));
    if (roll! < 248) made += CLEAR[roll! % CLEAR.length];
  }
  return made;
}

/** What is kept of it, which can't be turned back into it. */
export async function digest(token: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
