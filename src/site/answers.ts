/** What the API last answered. */
interface Last {
  answer?: unknown;
  at: number;
  /** Why it hasn't since, by the name the API gives it. */
  failed?: string;
}

const answers = new Map<string, Last>();
const watching = new Set<() => void>();

export const lastAnswer = (path: string) => answers.get(path);

export function watchAnswers(changed: () => void) {
  watching.add(changed);
  return () => watching.delete(changed);
}

function set(path: string, last: Last) {
  answers.set(path, last);
  for (const changed of watching) changed();
}
/** Has something shown as what the API answers at `path`. */
export const tell = (path: string, answer: unknown) => set(path, { answer, at: Date.now() });
/** Has it shown that the API didn't answer, beside what it last did. */
export const tellFailed = (path: string, failed: string) =>
  set(path, { at: 0, ...answers.get(path), failed });

function drop(which: (path: string) => boolean) {
  for (const path of answers.keys()) if (which(path)) answers.delete(path);
  for (const changed of watching) changed();
}
/** Forgets every answer whose address starts so, once it may have changed. */
export const forget = (start: string) => drop((path) => path.startsWith(start));
/** Whether an answer is a player's own. An invite's and a reset link's are anyone's, and the
 * platform owner signs in apart from the players. */
export const isOwn = (path: string) => !/^\/(dsps|resets|admin)\b/.test(path);
/** Forgets those, once someone else is here. */
export const forgetOwn = () => drop(isOwn);
