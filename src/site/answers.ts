/** What the API last answered. */
export interface Last {
  /** That, with the changes on their way to it already made. */
  answer?: unknown;
  at: number;
  /** Why it hasn't since, by the name the API gives it. */
  failed?: string;
}
/** Something that is made of an answer, while the API is told. */
export interface Change {
  make: (answer: unknown) => unknown;
  send: () => Promise<unknown>;
}
interface Kept extends Last {
  said?: unknown;
  changes: Change[];
  /** The last time it was asked for, until that is answered. */
  asking?: object;
}

const answers = new Map<string, Kept>();
const watching = new Set<() => void>();
const notice = () => {
  for (const changed of watching) changed();
};

/** What was there, where what comes says no more: then nothing that shows it is drawn again. */
export const same = <Value>(was: Value, now: Value) =>
  JSON.stringify(was) === JSON.stringify(now) ? was : now;

export const lastAnswer = (path: string): Last | undefined => answers.get(path);
export const isAsked = (path: string) => !!answers.get(path)?.asking;
export const changesTo = (path: string) => answers.get(path)?.changes ?? [];

export function watchAnswers(changed: () => void) {
  watching.add(changed);
  return () => watching.delete(changed);
}

function set(path: string, changed: Partial<Kept>) {
  const last = answers.get(path);
  const next = { at: 0, changes: [], ...last, ...changed };
  const made = next.changes.reduce((answer, { make }) => make(answer), next.said);
  next.answer = same(last?.answer, made);
  answers.set(path, next);
  notice();
}
/** Has something shown as what the API answers at `path`, whatever it was asked before. */
export const tell = (path: string, said: unknown) =>
  set(path, { said, at: Date.now(), failed: undefined, asking: undefined });
/** Has it say what the API has since made of it. */
export const amend = <Answer>(path: string, make: (said: Answer) => Answer) =>
  tell(path, make(answers.get(path)?.said as Answer));
/** Has it shown that the API didn't answer, beside what it last did. */
export const tellFailed = (path: string, failed: string) =>
  set(path, { failed, asking: undefined });

/** Notes that `path` is asked for. Gives whether that is still waited for: it isn't once it is
 * asked for again, told or forgotten. */
export function asking(path: string) {
  const mine = {};
  set(path, { asking: mine });
  return () => answers.get(path)?.asking === mine;
}

export const addChange = (path: string, change: Change) =>
  set(path, { changes: [...changesTo(path), change] });
/** Ends the first of the changes to `path`, which the API made, or didn't. What it was asked before
 * may not have it. */
export function endChange(path: string, made: boolean) {
  const [first, ...changes] = changesTo(path);
  const said = answers.get(path)?.said;
  set(path, { changes, said: made ? first!.make(said) : said, asking: undefined });
}

function drop(which: (path: string) => boolean) {
  for (const path of answers.keys()) if (which(path)) answers.delete(path);
  notice();
}
/** Forgets every answer whose address starts so, once it may have changed. */
export const forget = (start: string) => drop((path) => path.startsWith(start));
/** Whether an answer is a player's own. An invite's and a reset link's are anyone's, and the
 * platform owner signs in apart from the players. */
export const isOwn = (path: string) => !/^\/(dsps|resets|admin)\b/.test(path);
/** Forgets those, once someone else is here. */
export const forgetOwn = () => drop(isOwn);
