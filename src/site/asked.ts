import { useEffect, useSyncExternalStore } from 'react';
import {
  addChange,
  asking,
  changesTo,
  endChange,
  isAsked,
  isOwn,
  lastAnswer,
  tell,
  tellFailed,
  watchAnswers,
  type Change,
  type Last,
} from './answers.ts';
import { ask, Refusal } from './ask.ts';
import { askAs } from './session.ts';

/** Asks the API for what is at `path`, for every page that shows it. */
async function read(path: string) {
  const isWaited = asking(path);
  try {
    const answer = await (isOwn(path) ? askAs(path) : ask(path));
    if (isWaited()) tell(path, answer);
  } catch (failure) {
    if (isWaited()) tellFailed(path, failure instanceof Refusal ? failure.code : 'unreachable');
  }
}

/** A part of what is known at `path`, drawn again only when that part changes. */
const useLast = <Part>(path: string, part: (last?: Last) => Part) =>
  useSyncExternalStore(watchAnswers, () => part(lastAnswer(path)));

/** What the API answers at `path`: what it last did, and then what it does now, unless that is
 * less than `fresh` milliseconds old. */
export function useAsked<Answer>(path: string, fresh = 0) {
  const answer = useLast(path, (last) => last?.answer);
  const failed = useLast(path, (last) => last?.failed);
  // It can be forgotten while it is shown.
  const known = useLast(path, (last) => !!last);
  useEffect(() => {
    const { at = 0, failed } = lastAnswer(path) ?? {};
    if (!isAsked(path) && (failed || Date.now() - at >= fresh)) void read(path);
  }, [path, fresh, known]);
  return {
    answer: answer as Answer | undefined,
    failed,
    again: () => void read(path),
  };
}

/** Has the API change what it answers at `path`. Where its answer is lost it may have, so it is
 * asked how that is. */
export async function changeAt<Answer>(path: string, send: () => Promise<Answer>) {
  try {
    return await send();
  } catch (failure) {
    if (!(failure instanceof Refusal)) void read(path);
    throw failure;
  }
}

/** Waits for something done by the link at `path`, which is shown as ended where it has since. */
export async function through<Answer>(path: string, sending: Promise<Answer>) {
  try {
    return await sending;
  } catch (failure) {
    if (failure instanceof Refusal && /^no_(invite|reset)$/.test(failure.code))
      tellFailed(path, failure.code);
    throw failure;
  }
}

/** Shows a change to the answer at `path` while `send` has the API make it. Changes go one after
 * another, as one may undo the one before. After the last of them the API says how it is. */
export async function showAs<Answer>(
  path: string,
  make: (answer: Answer) => Answer,
  send: () => Promise<unknown>,
) {
  const isFirst = !changesTo(path).length;
  const change: Change = { make: (answer) => make(answer as Answer), send };
  addChange(path, change);
  if (!isFirst) return;
  for (let next: Change | undefined = change; next; next = changesTo(path)[0]) {
    const made = await next.send().then(
      () => true,
      () => false,
    );
    // It was forgotten meanwhile, and what is there now is someone else's.
    if (changesTo(path)[0] !== next) return;
    endChange(path, made);
  }
  void read(path);
}
