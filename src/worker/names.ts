import { DAILY } from '../games/servers.ts';
import { Fault } from './fault.ts';

/** Whether a name has a swear in it. The list of them is loaded for the first name that asks, as it
 * is a quarter of what a Worker does to start and few requests give a name. */
const swears = async (name: string) => (await import('./swears.ts')).swears(name);
/** What is as likely a part of someone's name, such as Glasscock, or of an innocent word. */
const DOUBTFUL = /cock|cum|dick|fag|nazi|nig|porn|puss|rape|sex|slut|tit|twat|wank/;
const DIGITS: Record<string, string> = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't' };
/** Without what is put between letters to get a word past, or in place of them. */
const plain = (name: string) => name.replace(/[^a-z0-9]/gi, '');

/** Addresses of the site's own, which no DSP can be found at. */
const TAKEN = new Set([
  'admin',
  'api',
  'assets',
  'claim',
  'forgot',
  'games',
  'help',
  'join',
  'leaderboards',
  'players',
  'poster',
  'privacy',
  'profile',
  'r',
  'signin',
  ...Object.keys(DAILY),
]);

type Said = Record<string, unknown>;

/** What was said for `name`, without spaces around it, refused as `invalid_<name>` unless it is as
 * `form` has it. */
function said(from: Said, name: string, form: RegExp) {
  const value = from[name];
  const text = typeof value === 'string' ? value.normalize('NFC').trim() : '';
  if (!form.test(text)) throw new Fault(`invalid_${name}`, 422);
  return text;
}

export async function username(from: Said) {
  const name = said(from, 'username', /^[a-z0-9_]{3,16}$/i);
  if ((await swears(name)) || (await swears(plain(name)))) throw new Fault('bad_username', 422);
  return name;
}

/** Whether a name that was let through deserves a look. */
export const isDoubtful = (name: string) =>
  DOUBTFUL.test(
    plain(name)
      .toLowerCase()
      .replace(/\d/g, (digit) => DIGITS[digit] ?? digit),
  );

/** A first or last name, which may be left out. */
export const personName = (from: Said, name: 'first' | 'last') =>
  from[name] === undefined ? '' : said(from, name, /^(?:[\p{L}\p{M}' .’-]{1,40})?$/u);

export function password(from: Said, name = 'password') {
  const value = from[name];
  if (typeof value !== 'string' || value.length < 8 || value.length > 100)
    throw new Fault(`invalid_${name}`, 422);
  return value;
}

export const email = (from: Said) =>
  said(from, 'email', /^[^\s<>@,;]{1,64}@[^\s<>@,;]+\.[^\s<>@,;]{2,}$/).toLowerCase();

export function code(from: Said) {
  const value = said(from, 'code', /^[a-z0-9]{2,16}$/i).toUpperCase();
  if (TAKEN.has(value.toLowerCase())) throw new Fault('bad_code', 422);
  return value;
}

export async function dspName(from: Said) {
  const name = said(from, 'name', /^[\p{L}\p{M}\p{N}&.,'’()/ -]{2,60}$/u);
  if (await swears(name)) throw new Fault('invalid_name', 422);
  return name;
}

/** An Amazon station, such as DNX4. */
export const station = (from: Said) =>
  said(from, 'station', /^[a-z]{3}[a-z0-9]{1,2}$/i).toUpperCase();
