import { useEffect, useSyncExternalStore } from 'react';
import { isOwn, lastAnswer, tell, tellFailed, watchAnswers } from './answers.ts';
import { ask, Refusal } from './ask.ts';
import { askAs } from './session.ts';

/** Someone else is signed in by now, and what this page asked for isn't theirs. */
const isOthers = (failure: unknown) =>
  failure instanceof Refusal && failure.code === 'other_player';

/** Asks the API for what is at `path`, for every page that shows it. */
const read = (path: string) =>
  (isOwn(path) ? askAs(path) : ask(path)).then(
    (answer) => tell(path, answer),
    (failure) => {
      if (isOthers(failure)) return;
      tellFailed(path, failure instanceof Refusal ? failure.code : 'unreachable');
    },
  );

/** What the API answers at `path`: what it last did, and then what it does now, unless that is
 * less than `fresh` milliseconds old. */
export function useAsked<Answer>(path: string, fresh = 0) {
  const last = useSyncExternalStore(watchAnswers, () => lastAnswer(path));
  const known = !!last;
  // At first, and again once it is forgotten.
  useEffect(() => {
    if (!known) void read(path);
  }, [path, known]);
  useEffect(() => {
    const kept = lastAnswer(path);
    if (kept && (kept.failed || Date.now() - kept.at >= fresh)) void read(path);
  }, [path, fresh]);
  return {
    answer: last?.answer as Answer | undefined,
    failed: last?.failed,
    again: () => void read(path),
  };
}

/** The changes on their way to each path: what was there before them, and the last. */
const changing = new Map<string, { was: unknown; last: Promise<unknown> }>();

/** Shows `answer` at `path` while `send` has the API make it so. Changes go one after another, as
 * one may undo the one before, and after the last of them the API says how it is. */
export function showAs(path: string, answer: unknown, send: () => Promise<unknown>) {
  const { was, last } = changing.get(path) ?? {
    was: lastAnswer(path)?.answer,
    last: Promise.resolve(),
  };
  tell(path, answer);
  const sent = last.then(send).catch((failure: unknown) => {
    if (!isOthers(failure)) tell(path, was);
  });
  changing.set(path, { was, last: sent });
  void sent.then(() => {
    if (changing.get(path)?.last !== sent) return;
    changing.delete(path);
    void read(path);
  });
}
