import { englishDataset, englishRecommendedTransformers, RegExpMatcher } from 'obscenity';
import { DAILY } from '../games/servers.ts';
import { Fault } from './fault.ts';

/** Names of people, which have a swear word in them or read like one. */
const PEOPLE =
  'analilia analise cumming cummings cummins dickens dickerson dickey dickinson dickman dickson dikshit fagan fagin fukuda fukui fukumoto fukunaga fukushima harshit hooker kikel penistone pissarro shitara slutsky twatson vandyke wankowski';
const { blacklistedTerms, whitelistedTerms = [] } = englishDataset.build();
const swears = new RegExpMatcher({
  blacklistedTerms,
  whitelistedTerms: [...whitelistedTerms, ...PEOPLE.split(' ')],
  ...englishRecommendedTransformers,
});
/** What is as likely a part of someone's name, such as Glasscock, or of an innocent word. */
const DOUBTFUL = /cock|cum|dick|fag|hooker|nazi|nig|porn|puss|rape|sex|slut|tit|twat|wank/;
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
  'invite',
  'join',
  'leaderboards',
  'players',
  'poster',
  'privacy',
  'profile',
  'r',
  'signin',
  'terms',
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

export function username(from: Said) {
  const name = said(from, 'username', /^[a-z0-9_]{3,16}$/i);
  if (swears.hasMatch(name) || swears.hasMatch(plain(name))) throw new Fault('bad_username', 422);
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

/** What is left of something without the letters a name can't have, and no longer than one may be. */
const cleaned = (value: unknown, not: RegExp, most: number) =>
  [...(typeof value === 'string' ? value : '').normalize('NFC').replace(not, '')]
    .slice(0, most)
    .join('')
    .trim();

/** A name Dispatch says, as far as it can be shown. */
export const personShown = (name: unknown) => cleaned(name, /[^\p{L}\p{M}' .’-]/gu, 40);
/** The same of a DSP, which is at least called by its code. */
export const dspShown = (name: unknown, code: string) =>
  cleaned(name, /[^\p{L}\p{M}\p{N}&+#!@.,'’()/ -]/gu, 60) || code;

/** A username for someone by their name, or for anyone where it makes none. */
export function usernameFrom(first: string, last: string) {
  const [start, end] = [first, last].map((name) => plain(name.normalize('NFKD')).toLowerCase());
  const name = [start!.slice(0, 14), end].filter(Boolean).join('_').slice(0, 16);
  try {
    return username({ username: name });
  } catch {
    return 'player';
  }
}

export function password(from: Said, name = 'password') {
  const value = from[name];
  if (typeof value !== 'string' || value.length < 8 || value.length > 100)
    throw new Fault(`invalid_${name}`, 422);
  return value;
}

export const email = (from: Said) =>
  said(from, 'email', /^[^\s<>@,;]{1,64}@[^\s<>@,;]+\.[^\s<>@,;]{2,}$/).toLowerCase();
/** An address Dispatch says, or none where no code could be sent to it. */
export function emailShown(value: unknown) {
  try {
    return email({ email: value });
  } catch {
    return null;
  }
}

/** A short code as Dispatch has it. One of the site's own addresses may be a DSP's there. */
export const codeSaid = (value: unknown) =>
  said({ code: value }, 'code', /^[a-z0-9]{2,16}$/i).toUpperCase();
/** The address of a DSP's dashboard, which a link leads to. */
export const homeSaid = (value: unknown) => said({ home: value }, 'home', /^https?:\/\/[^\s/]+$/);

export function code(from: Said) {
  const value = said(from, 'code', /^[a-z0-9]{2,16}$/i).toUpperCase();
  if (TAKEN.has(value.toLowerCase())) throw new Fault('bad_code', 422);
  return value;
}

export function dspName(from: Said) {
  const name = said(from, 'name', /^[\p{L}\p{M}\p{N}&+#!@.,'’()/ -]{2,60}$/u);
  if (swears.hasMatch(name)) throw new Fault('invalid_name', 422);
  return name;
}

/** An Amazon station, such as DNX4. */
export const station = (from: Said) =>
  said(from, 'station', /^[a-z]{3}[a-z0-9]{1,2}$/i).toUpperCase();
/** One Dispatch says, which a DSP there may not have yet. */
export const stationShown = (value: unknown) => cleaned(value, /[^a-z0-9]/gi, 16).toUpperCase();
