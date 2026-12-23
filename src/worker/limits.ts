import { Fault } from './fault.ts';

/** Whose requests are counted together: an address, which is often a whole station's. Of IPv6
 * anyone may have more addresses than could be counted, all beginning with the same 48 bits. */
export function lineOf(request: Request) {
  const address = request.headers.get('cf-connecting-ip') ?? '';
  if (!address.includes(':')) return address;
  const [start, end] = address.split('::').map((half) => (half ? half.split(':') : []));
  const left = 8 - start!.length - (end?.length ?? 0);
  return [...start!, ...Array<string>(left).fill('0'), ...(end ?? [])].slice(0, 3).join(':');
}

/** Counts a request that costs so much, and refuses it where there were too many this minute. When
 * they can't be counted everyone is let in. */
export async function within(limit: RateLimit, key: string, cost: number) {
  const { success } = await limit.limit({ key, delta: cost }).catch((failure: unknown) => {
    console.error(failure);
    return { success: true };
  });
  if (!success) throw new Fault('too_many', 429);
}
