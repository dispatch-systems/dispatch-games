// A hint is a fact about the code. The fact itself is kept, so a later hint can take it into
// account even if the wording changes.
import { CODES, feedback, type Code } from './rules.ts';

/** Places are counted from 0, and turns from 1. */
export type Hint =
  | { kind: 'even'; count: number }
  | { kind: 'total'; sum: number }
  | { kind: 'pair'; places: [number, number]; sum: number }
  | { kind: 'greater'; place: number; than: number }
  | { kind: 'parity'; place: number; odd: boolean }
  | { kind: 'includes'; digit: number }
  | { kind: 'excludes'; digits: [number, number] }
  | { kind: 'misplaced'; turn: number; place: number; digit: number }
  | { kind: 'position'; place: number; digit: number };

const PLACE = ['first', 'second', 'third', 'last'];

export function text(hint: Hint): string {
  switch (hint.kind) {
    case 'even':
      if (hint.count === 0) return 'All four digits are odd.';
      if (hint.count === 1) return 'Exactly one digit is even.';
      if (hint.count === 4) return 'All four digits are even.';
      return `Exactly ${hint.count} digits are even.`;
    case 'total':
      return `The digits add up to ${hint.sum}.`;
    case 'pair':
      return `The ${PLACE[hint.places[0]]} and ${PLACE[hint.places[1]]} digits add up to ${hint.sum}.`;
    case 'greater':
      return `The ${PLACE[hint.place]} digit is greater than the ${PLACE[hint.than]}.`;
    case 'parity':
      return `The ${PLACE[hint.place]} digit is ${hint.odd ? 'odd' : 'even'}.`;
    case 'includes':
      return `${hint.digit} is in the code.`;
    case 'excludes':
      return `Neither ${hint.digits[0]} nor ${hint.digits[1]} is in the code.`;
    case 'misplaced':
      return `The ${hint.digit} in attempt ${hint.turn} belongs in a different spot.`;
    case 'position':
      return `The ${PLACE[hint.place]} digit is ${hint.digit}.`;
  }
}

/** Whether the fact is true of a code. */
export function matches(hint: Hint, code: Code): boolean {
  const digit = (place: number) => Number(code[place]);
  switch (hint.kind) {
    case 'even':
      return [...code].filter((d) => Number(d) % 2 === 0).length === hint.count;
    case 'total':
      return [...code].reduce((sum, d) => sum + Number(d), 0) === hint.sum;
    case 'pair':
      return digit(hint.places[0]) + digit(hint.places[1]) === hint.sum;
    case 'greater':
      return digit(hint.place) > digit(hint.than);
    case 'parity':
      return (digit(hint.place) % 2 === 1) === hint.odd;
    case 'includes':
      return code.includes(String(hint.digit));
    case 'excludes':
      return hint.digits.every((d) => !code.includes(String(d)));
    case 'misplaced':
      return code.includes(String(hint.digit)) && digit(hint.place) !== hint.digit;
    case 'position':
      return digit(hint.place) === hint.digit;
  }
}

/** Every fact there is to tell of `answer`, after `guesses`. */
export function facts(answer: Code, guesses: readonly Code[]): Hint[] {
  const digits = [...answer].map(Number);
  const found: Hint[] = [
    { kind: 'even', count: digits.filter((d) => d % 2 === 0).length },
    { kind: 'total', sum: digits.reduce((sum, d) => sum + d, 0) },
  ];
  digits.forEach((digit, place) => {
    found.push(
      { kind: 'parity', place, odd: digit % 2 === 1 },
      { kind: 'includes', digit },
      { kind: 'position', place, digit },
    );
    for (let other = place + 1; other < digits.length; other++) {
      found.push({ kind: 'pair', places: [place, other], sum: digit + digits[other]! });
      const [high, low] = digit > digits[other]! ? [place, other] : [other, place];
      found.push({ kind: 'greater', place: high, than: low });
    }
  });
  const absent = Array.from({ length: 10 }, (_, d) => d).filter((d) => !digits.includes(d));
  absent.forEach((one, i) => {
    for (const other of absent.slice(i + 1)) found.push({ kind: 'excludes', digits: [one, other] });
  });
  guesses.forEach((guess, i) => {
    [...guess].forEach((d, place) => {
      if (d !== answer[place] && answer.includes(d))
        found.push({ kind: 'misplaced', turn: i + 1, place, digit: Number(d) });
    });
  });
  return found;
}

/** The hints worth taking: new kinds of fact that roughly halve what the code can still be.
 * Every two codes differ somewhere, so there is one until a single code is left. */
export function useful(answer: Code, guesses: readonly Code[], hints: readonly Hint[]): Hint[] {
  const shown = guesses.map((guess) => ({ guess, ...feedback(answer, guess) }));
  const possible = CODES.filter(
    (code) =>
      shown.every(({ guess, placed, misplaced }) => {
        const of = feedback(code, guess);
        return of.placed === placed && of.misplaced === misplaced;
      }) && hints.every((hint) => matches(hint, code)),
  );
  const total = possible.length;
  if (total <= 1) return [];
  const options = facts(answer, guesses).flatMap((hint) => {
    const left = possible.filter((code) => matches(hint, code)).length;
    if (left === 0 || left === total) return [];
    const repeated = hints.some((old) => old.kind === hint.kind);
    const settles = left === 1 && total > 2;
    const penalty = (repeated ? total : 0) + (settles ? 2 * total : 0);
    return [{ hint, cost: penalty + Math.abs(2 * left - total) }];
  });
  const best = Math.min(...options.map(({ cost }) => cost));
  return options.filter(({ cost }) => cost <= best + Math.floor(total / 5)).map(({ hint }) => hint);
}
