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

/** What a request says, which is always an object. None of it is checked yet. */
export async function body(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > MOST) throw new Fault('too_large', 413);
  try {
    const said: unknown = JSON.parse(text);
    if (said && typeof said === 'object' && !Array.isArray(said))
      return said as Record<string, unknown>;
  } catch {
    // Not JSON: refused below.
  }
  throw new Fault('invalid', 400);
}
