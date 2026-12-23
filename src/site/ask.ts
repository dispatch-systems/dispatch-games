/** A request the API refused, by the name it gives why. */
export class Refusal extends Error {
  readonly code: string;
  /** What else it says, such as a username that is free. */
  readonly more: Record<string, unknown>;
  constructor(code: string, more: Record<string, unknown> = {}) {
    super(code);
    this.code = code;
    this.more = more;
  }
}

export const isRefused = (failure: unknown, code: string) =>
  failure instanceof Refusal && failure.code === code;

const WAIT = 10_000;

/** Asks the API for what is at `path`, or sends it something. Meant for the player `by`, it is
 * refused where someone else is signed in. */
export async function ask<Answer = object>(
  path: string,
  sent?: object,
  by?: number,
): Promise<Answer> {
  // Not `AbortSignal.timeout`, which an iPhone held at iOS 15 doesn't have.
  const late = new AbortController();
  setTimeout(() => late.abort(), WAIT);
  const response = await fetch(`/api${path}`, {
    ...(sent && { method: 'POST', body: JSON.stringify(sent) }),
    ...(by && { headers: { 'x-player': String(by) } }),
    signal: late.signal,
  });
  const answer = (await response.json()) as Record<string, unknown>;
  // The API's own failure says as little as none: what was sent may have been done.
  if (answer.error === 'internal') throw new Error('internal');
  if (!response.ok) throw new Refusal(String(answer.error), answer);
  return answer as Answer;
}
