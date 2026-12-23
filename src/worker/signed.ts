import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Sent } from '../games/daily.ts';
import { Fault } from './fault.ts';
import { object, textOf } from './respond.ts';

const MINUTE = 60_000;
/** How long a request from Dispatch is good for, and the most it says: a DSP with everyone in it. */
const REQUEST = 5 * MINUTE;
const MOST = 512 * 1024;
/** How long a ticket is good for, and how far apart the two clocks may be. */
const TICKET = MINUTE;
const APART = MINUTE / 2;
/** How long someone new has to pick a username. */
const PASS = 60 * MINUTE;

const signatureOf = (secret: string, what: string) =>
  createHmac('sha256', secret).update(what).digest('base64url');

/** Whether `signature` is the one `what` has under the secret, which takes as long to tell of any. */
function isSigned(secret: string, what: string, signature: string) {
  const [made, given] = [signatureOf(secret, what), signature].map((each) => Buffer.from(each));
  return made!.length === given!.length && timingSafeEqual(made!, given!);
}

/** What Dispatch's own server says, and when it said so. Nothing in it is looked at before its
 * signature is. */
export async function saidByDispatch(request: Request, secret: string, now: number) {
  const refused = new Fault('not_signed', 401);
  const at = request.headers.get('x-dispatch-at') ?? '';
  if (!/^\d{1,15}$/.test(at) || Math.abs(now - Number(at)) > REQUEST) throw refused;
  const text = await textOf(request, MOST);
  const signature = request.headers.get('x-dispatch-signature') ?? '';
  if (!isSigned(secret, `sync.${at}.${text}`, signature)) throw refused;
  return { ...object(text), at: Number(at) };
}

const ended = () => new Fault('ticket_ended', 422);

/** What was signed as a `kind`, which a browser has carried. */
function carried(secret: string, kind: 'ticket' | 'pass', given: unknown) {
  const [payload = '', signature = '', more] = String(given).split('.');
  if (more !== undefined || !isSigned(secret, `${kind}.${payload}`, signature)) throw ended();
  return JSON.parse(Buffer.from(payload, 'base64url').toString()) as Sent;
}

/** A ticket of Dispatch's, which names whoever is at its dashboard. */
export interface Ticket {
  id: string;
  /** When its use needn't be remembered any longer. */
  until: number;
  /** Nobody for the platform owner. */
  who: Member | undefined;
}
/** A member of a DSP, as Dispatch names both. */
export interface Member {
  dsp: string;
  member: string;
}

export function ticketOf(secret: string, given: unknown, now: number): Ticket {
  const { id, at, kind, dsp, member } = carried(secret, 'ticket', given);
  if (typeof id !== 'string' || typeof at !== 'number') throw ended();
  const until = at + TICKET + APART;
  if (now > until || now < at - APART) throw ended();
  if (kind === 'admin') return { id, until, who: undefined };
  if (kind !== 'member' || typeof dsp !== 'string' || typeof member !== 'string') throw ended();
  return { id, until, who: { dsp, member } };
}

/** What lets someone new pick a username, once. */
export function passFor(secret: string, { dsp, member }: Member, at: number) {
  const payload = Buffer.from(JSON.stringify({ dsp, member, at })).toString('base64url');
  return `${payload}.${signatureOf(secret, `pass.${payload}`)}`;
}

export function passed(secret: string, given: unknown, now: number) {
  const pass = carried(secret, 'pass', given) as unknown as Member & { at: number };
  if (now > pass.at + PASS) throw ended();
  return pass;
}
