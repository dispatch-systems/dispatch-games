import { Fault } from './fault.ts';

/** The most a page's request may say. The longest move says far less. */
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

/** A request's text. One that says more than `most` is refused with the rest unread, as it may be
 * 100 MB. */
export async function textOf(request: Request, most: number) {
  const parts: AsyncIterable<Uint8Array> | [] = request.body ?? [];
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for await (const part of parts) {
    size += part.byteLength;
    if (size > most) throw new Fault('too_large', 413);
    text += decoder.decode(part, { stream: true });
  }
  return text + decoder.decode();
}

/** What a request's text says, which is always an object. None of it is checked yet. */
export function object(text: string): Record<string, unknown> {
  try {
    const said: unknown = JSON.parse(text);
    if (said && typeof said === 'object' && !Array.isArray(said))
      return said as Record<string, unknown>;
  } catch {
    // Not JSON: refused below.
  }
  throw new Fault('invalid', 400);
}

/** What a page's request says. */
export const body = async (request: Request) => object(await textOf(request, MOST));
