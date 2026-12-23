import { useEffect, useSyncExternalStore } from 'react';
import { lastAnswer, tell, tellFailed, watchAnswers } from './answers.ts';
import { Refusal } from './ask.ts';
import { askAs } from './session.ts';

/** Asks the API for what is at `path`, for every page that shows it. */
const ask = (path: string) =>
  askAs(path).then(
    (answer) => tell(path, answer),
    (failure) => tellFailed(path, failure instanceof Refusal ? failure.code : 'unreachable'),
  );

/** What the API answers at `path`: what it last did, and then what it does now, unless that is
 * less than `fresh` milliseconds old. */
export function useAsked<Answer>(path: string, fresh = 0) {
  const last = useSyncExternalStore(watchAnswers, () => lastAnswer(path));
  useEffect(() => {
    const known = lastAnswer(path);
    if (!known || known.failed || Date.now() - known.at >= fresh) void ask(path);
  }, [path, fresh]);
  return {
    answer: last?.answer as Answer | undefined,
    failed: last?.failed,
    again: () => void ask(path),
  };
}
