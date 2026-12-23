import { dayAt } from './clock.ts';
import { Fault } from './fault.ts';
import { digest, token } from './tokens.ts';

const MINUTE = 60_000;
/** How long a code works, and how many wrong ones it takes. */
const LASTS = 15 * MINUTE;
const TRIES = 5;
/** The most codes sent to one address in a day. */
const A_DAY = 5;
/** The most sent in a day to everyone together. */
const ALL_DAY = 1000;
const SENT = 'SELECT coalesce(sum(sent), 0) FROM codes';
/** How long a proven address may be used for. */
const PROVEN = 60 * MINUTE;

const sixDigits = () =>
  String(crypto.getRandomValues(new Uint32Array(1))[0]! % 1_000_000).padStart(6, '0');

/** Emails a code to `address`: at most one a minute, unless the last was used up. */
export async function sendCode(env: Env, address: string, now: number) {
  if (!env.MAIL_FROM) throw new Fault('no_email', 503);
  const day = dayAt(now);
  const code = sixDigits();
  const { meta } = await env.DB.prepare(
    `INSERT INTO codes (email, code, sent_at, day)
     SELECT ?1, ?2, ?3, ?4 WHERE (${SENT} WHERE day=?4)<${ALL_DAY}
     ON CONFLICT DO UPDATE SET code=excluded.code, tries=0, sent_at=excluded.sent_at,
       sent=iif(day=excluded.day, sent+1, 1), day=excluded.day
     WHERE (sent_at<=?3-${MINUTE} OR tries>=${TRIES}) AND (day<>excluded.day OR sent<${A_DAY})`,
  )
    .bind(address, await digest(address + code), now, day)
    .run();
  if (!meta.changes) {
    const row = await env.DB.prepare(
      `SELECT (${SENT} WHERE day=?1) AS today,
         (SELECT sent_at FROM codes WHERE email=?2 AND tries<${TRIES}) AS last`,
    )
      .bind(day, address)
      .first<{ today: number; last: number | null }>();
    if (row!.today >= ALL_DAY) console.error(`${ALL_DAY} codes were sent today, so no more are.`);
    // One sent a moment ago is still there to be used.
    const isThere = (row!.last ?? 0) > now - MINUTE;
    throw new Fault(isThere ? 'too_many_codes' : 'no_more_codes', 429);
  }
  await env.EMAIL.send({
    from: { name: 'Dispatch Games', email: env.MAIL_FROM },
    to: address,
    subject: `${code} is your Dispatch Games code`,
    text: `Your code is ${code}. It works for 15 minutes.\n\nIf you didn't ask for it, ignore this email.`,
  });
}

/** Trades the code an address was sent for a pass that proves the address. */
export async function checkCode(db: D1Database, address: string, code: string, now: number) {
  // Counted before it is looked at, so guesses sent at once count too.
  const row = await db
    .prepare(
      `UPDATE codes SET tries=tries+1 WHERE email=? AND sent_at>? AND tries<${TRIES}
       RETURNING code`,
    )
    .bind(address, now - LASTS)
    .first<{ code: string }>();
  if (!row) throw new Fault('code_expired', 422);
  if (row.code !== (await digest(address + code))) throw new Fault('wrong_code', 422);
  const pass = token();
  // Whoever ends the code is who it worked for.
  const [ended] = await db.batch([
    db
      .prepare(`UPDATE codes SET code='', tries=${TRIES} WHERE email=? AND code=?`)
      .bind(address, row.code),
    db
      .prepare('INSERT INTO passes (token, email, expires_at) SELECT ?, ?, ? WHERE changes()=1')
      .bind(await digest(pass), address, now + PROVEN),
  ]);
  if (!ended!.meta.changes) throw new Fault('code_expired', 422);
  return pass;
}

/** The address a pass proves. */
export async function provenBy(db: D1Database, pass: unknown, now: number) {
  const row = await db
    .prepare('SELECT email FROM passes WHERE token=? AND expires_at>?')
    .bind(await digest(String(pass)), now)
    .first<{ email: string }>();
  if (!row) throw new Fault('code_expired', 422);
  return row.email;
}

/** Uses a pass up, for what it may be used for once. */
export async function spend(db: D1Database, pass: unknown) {
  const { meta } = await db
    .prepare('DELETE FROM passes WHERE token=?')
    .bind(await digest(String(pass)))
    .run();
  if (!meta.changes) throw new Fault('code_expired', 422);
}
