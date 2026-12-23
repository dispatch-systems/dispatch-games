import { createHmac } from 'node:crypto';
import type { Arrival, Player } from '../../src/api.ts';
import worker from '../../src/worker/index.ts';
import { Browser, testEnv } from './site.ts';

/** Signs as Dispatch does, under the secret the two share. */
export const signed = (what: string, secret: string = testEnv.DISPATCH_SECRET!) =>
  createHmac('sha256', secret).update(what).digest('base64url');

/** Asks what Dispatch's own server does. `changed` is what became of the request on its way. */
export async function tell(
  path: string,
  said: object,
  changed: { at?: number; body?: string; secret?: string } = {},
): Promise<Record<string, unknown> & { status: number }> {
  const { at = Date.now(), secret } = changed;
  const body = JSON.stringify(said);
  const headers = {
    'x-dispatch-at': String(at),
    'x-dispatch-signature': signed(`sync.${at}.${body}`, secret),
    'cf-connecting-ip': '10.9.9.9',
  };
  const request = new Request(`https://games.test/api/dispatch/${path}`, {
    method: 'POST',
    headers,
    body: changed.body ?? body,
  });
  const response = await worker.fetch(request as never, testEnv);
  return { ...((await response.json()) as Record<string, unknown>), status: response.status };
}

export interface Member {
  id: string;
  first: string;
  last: string;
  owner: boolean;
  email: string | null;
}
let made = 0;
/** A DSP on Dispatch, and whoever has opened Games there. */
export class Dashboard {
  readonly id = `dsp-${++made}`;
  code = `NL${made}`;
  name = 'Northline Logistics';
  station = 'DNX4';
  on = true;
  members: Member[] = [];
  /** Says how it now is. */
  sync = (changed?: Parameters<typeof tell>[2]) => {
    const { id, code, name, station, on, members } = this;
    const home = `https://${code.toLowerCase()}.dashboard.test`;
    return tell('sync', { dsp: { id, code, name, station, home }, on, members }, changed);
  };
  /** Someone opens Games for the first time, which the site is told before they get a ticket. */
  async member(said: Partial<Member> = {}) {
    const id = `member-${++made}`;
    const member = { id, first: 'Maria', last: 'G', owner: false, email: null, ...said };
    this.members.push(member);
    await this.sync();
    return member;
  }
  ticket({ id: member, ...said }: Member, changed: object = {}) {
    const ticket = { kind: 'member', dsp: this.id, member, ...said };
    return ticketOf({ ...ticket, ...changed });
  }
  /** Opens Games as a member, in a browser of theirs. */
  enter = (member: Member, browser = new Browser()) =>
    browser.post('/api/dispatch/enter', { ticket: this.ticket(member) }) as Promise<Entering>;
  /** The same for someone new, who then picks a username. */
  async player(username: string, said?: Partial<Member>) {
    const member = await this.member(said);
    const browser = new Browser();
    const { arrival } = await this.enter(member, browser);
    const answer = await browser.post('/api/dispatch/join', { pass: arrival!.pass, username });
    browser.id = (answer.me as Player).id;
    return { member, browser };
  }
}
export type Entering = { status: number; error?: string; me?: Player; arrival?: Arrival };

export function ticketOf(said: object) {
  const id = `${++made}`.padStart(32, '0');
  const payload = Buffer.from(JSON.stringify({ id, at: Date.now(), ...said })).toString(
    'base64url',
  );
  return `${payload}.${signed(`ticket.${payload}`)}`;
}
