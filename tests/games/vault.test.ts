import { expect, test } from 'vitest';
import { BLANK, cursor, enter, wrong, type Entry } from '../../src/games/vault/entry.ts';
import { facts, matches, text, useful, type Hint } from '../../src/games/vault/hints.ts';
import { CODES, feedback } from '../../src/games/vault/rules.ts';
import { vault, type VaultBoard } from '../../src/games/vault/server.ts';
import { Played } from './day.ts';

test('a code is four digits, none twice, and may begin with zero', () => {
  expect(CODES).toHaveLength(5040);
  expect(CODES[0]).toBe('0123');
  expect(feedback('6418', '4568')).toEqual({ placed: 1, misplaced: 2 });
  expect(feedback('0418', '2369')).toEqual({ placed: 0, misplaced: 0 });
});

test('every fact told of a code is true of it', () => {
  const untrue = CODES.flatMap((code) =>
    facts(code, ['0123', '9876'])
      .filter((fact) => !matches(fact, code))
      .map((fact) => `${code}: ${text(fact)}`),
  );
  expect(untrue).toEqual([]);
});

test('each hint narrows what the code can be, until only one is left', () => {
  const answer = '6418';
  const guesses = ['2034', '0172', '6839', '4568'];
  let possible = [answer, '4816', '5860', '6258', '6580', '6748'];
  const taken: Hint[] = [];
  while (possible.length > 1) {
    const hint = useful(answer, guesses, taken)[0]!;
    const left = possible.filter((code) => matches(hint, code));
    expect(left).toContain(answer);
    expect(left.length).toBeLessThan(possible.length);
    possible = left;
    taken.push(hint);
  }
  expect(useful(answer, guesses, taken)).toEqual([]);
  expect(useful(answer, [...guesses.slice(0, 3), '6148'], [])).toEqual([]);
});

test('hints and misses each take from the score, and a code found is worth at least one', () => {
  const day = new Played(vault, { code: '0123' });
  for (let taken = 1; taken <= 3; taken++) {
    const shown = day.send('hint') as VaultBoard;
    expect(shown.hints).toHaveLength(taken);
    expect(shown.answer).toBeNull();
  }
  expect(() => day.send('hint')).toThrow('no_hints');
  for (const code of ['1234', '5678', '8901', '2345', '9876']) {
    day.send('guess', { code });
    expect(day.points()).toBeNull();
  }
  expect(() => day.send('guess', { code: '1234' })).toThrow('already_tried');
  expect((day.send('guess', { code: '0123' }) as VaultBoard).answer).toBe('0123');
  expect(day.points()).toBe(1);
  expect(vault.tally!({}, day.play, 1)).toEqual({ opened: 1, withoutHints: 0, best: 6, hints: 3 });
});

test('six wrong codes end the day with nothing scored and the code shown', () => {
  const day = new Played(vault, { code: '0123' });
  for (const code of ['1234', '5678', '8901', '2345', '9876', '4567']) {
    expect((day.view() as VaultBoard).answer).toBeNull();
    day.send('guess', { code });
  }
  expect((day.view() as VaultBoard).answer).toBe('0123');
  expect(day.points()).toBe(0);
  const before = { opened: 2, withoutHints: 1, best: 3, hints: 4 };
  expect(vault.tally!(before, day.play, 0)).toEqual(before);
});

test('the first guess right scores ten', () => {
  const day = new Played(vault, { code: '0123' });
  day.send('guess', { code: '0123' });
  expect(day.points()).toBe(vault.most);
});

test.each(['012', '01234', '0012', 'abcd', 123, undefined])('%s is no code', (code) => {
  expect(() => new Played(vault, { code: '0123' }).send('guess', { code })).toThrow('invalid_code');
});

test('digits fill the first gap, or the place chosen, and are taken back the same way', () => {
  const type = (entry: Entry, ...keys: string[]) => keys.reduce(enter, entry);
  expect(type({ code: BLANK }, '4', '0', 'x').code).toBe('40--');
  expect(type({ code: '4096' }, '7').code).toBe('4096');
  expect(type({ code: '4096', picked: 1 }, '7').code).toBe('4796');
  expect(type({ code: '4096' }, 'Backspace', 'Backspace').code).toBe('40--');
  const gap = type({ code: '4096', picked: 1 }, 'Backspace');
  expect([gap.code, cursor(gap)]).toEqual(['4-96', 1]);
  expect(type({ code: BLANK }, 'Backspace').code).toBe(BLANK);
});

test.each([
  ['409-', 'Enter four digits'],
  ['4099', 'Use four different digits'],
  ['1234', 'Already tried'],
  ['4096', undefined],
])('of %s it says: %s', (code, said) => {
  expect(wrong(code, ['1234'])).toBe(said);
});
