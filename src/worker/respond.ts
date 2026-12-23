import { Fault } from './fault.ts';

/** The most a request may say. The longest move says far less. */
const MOST = 4096;

export function json(value: unknown, { status = 200, cookies = [] as string[] } = {}) {
  const headers = new Headers({
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  for (const cookie of cookies) headers.append('set-cookie', cookie);
  return Response.json(value, { status, headers });
}

/** A failure, by the name the site knows it by, with what else it says. */
export const error = (name: string, status: number, more?: object) =>
  json({ error: name, ...more }, { status });

/** What a request says, which is always an object. None of it is checked yet. One that says more than
 * the most is refused with the rest unread, as it may be 100 MB. */
export async function body(request: Request): Promise<Record<string, unknown>> {
  const parts: AsyncIterable<Uint8Array> | [] = request.body ?? [];
  const decoder = new TextDecoder();
  let text = '';
  for await (const part of parts) {
    text += decoder.decode(part, { stream: true });
    if (text.length > MOST) throw new Fault('too_large', 413);
  }
  try {
    const said: unknown = JSON.parse(text);
    if (said && typeof said === 'object' && !Array.isArray(said))
      return said as Record<string, unknown>;
  } catch {
    // Not JSON: refused below.
  }
  throw new Fault('invalid', 400);
}
