import { Fault } from './fault.ts';

const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
/** The most a request may say. The longest move says far less. */
const MOST = 4096;

export const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: HEADERS });

/** A failure, by the name the site knows it by. */
export const error = (name: string, status: number) => json({ error: name }, status);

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
