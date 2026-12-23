import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { token } from './tokens.ts';

/** What a guess costs: 16 MB of memory, five times over. A Worker has 128 MB in all. */
const COST = { N: 2 ** 14, r: 8, p: 5 };
const LENGTH = 32;

const hash = (password: string, salt: Buffer) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password.normalize('NFKC'), salt, LENGTH, COST, (failure, key) =>
      failure ? reject(failure) : resolve(key),
    ),
  );

/** A password as it is kept: its salt, and what the two come to. */
export async function lock(password: string) {
  const salt = randomBytes(16);
  return `${salt.toString('base64')}.${(await hash(password, salt)).toString('base64')}`;
}

/** Whether a password is the one that is kept. Of a player with none it takes as long to say no. */
export async function unlocks(password: string, kept: string) {
  const [salt, key] = kept.split('.').map((part) => Buffer.from(part, 'base64'));
  const made = await hash(password, salt!);
  return !!key?.length && timingSafeEqual(made, key);
}

/** What is kept of a player who has no password, as Dispatch lets them in. No password comes to it,
 * having no dot, and it is as hard to guess, as their cookies are made from it. */
export const none = token;
export const isNone = (kept: string) => !kept.includes('.');
