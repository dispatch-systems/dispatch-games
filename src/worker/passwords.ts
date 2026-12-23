import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';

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

export async function unlocks(password: string, kept: string) {
  const [salt, key] = kept.split('.').map((part) => Buffer.from(part, 'base64'));
  return !!key?.length && timingSafeEqual(await hash(password, salt!), key);
}
