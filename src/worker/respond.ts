const HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

export const json = (value: unknown, status = 200) =>
  Response.json(value, { status, headers: HEADERS });

/** A failure, by the name the site knows it by. */
export const error = (name: string, status: number) => json({ error: name }, status);
