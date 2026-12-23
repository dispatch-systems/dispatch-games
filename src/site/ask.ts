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

const WAIT = 15_000;

/** Asks the API for what is at `path`, or sends it something. */
export async function ask<Answer = object>(path: string, sent?: object): Promise<Answer> {
  const response = await fetch(`/api${path}`, {
    ...(sent && { method: 'POST', body: JSON.stringify(sent) }),
    signal: AbortSignal.timeout(WAIT),
  });
  const answer = (await response.json()) as Record<string, unknown>;
  if (!response.ok) throw new Refusal(String(answer.error), answer);
  return answer as Answer;
}
