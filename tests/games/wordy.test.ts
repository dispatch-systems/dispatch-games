import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { letterMarks, typing } from '../../src/games/wordy/board.ts';
import { marks, type Mark } from '../../src/games/wordy/rules.ts';
import { wordy, type WordyBoard } from '../../src/games/wordy/server.ts';
import { has } from '../../src/games/wordy/words.ts';
import { shorten } from '../../tooling/words.ts';
import { Played } from './day.ts';

const SHORT: Record<string, Mark> = { '2': 'right', '1': 'elsewhere', '0': 'absent' };

test.each([
  ['crane', 'crane', '22222'],
  ['crane', 'nacre', '11112'],
  ['crane', 'moist', '00000'],
  // One `e` in the word: the one in its place takes it, and the others are not in it.
  ['crane', 'eerie', '00102'],
  // Two `l`s guessed, one held: the first is elsewhere, the second not in it.
  ['slate', 'hello', '01100'],
  // Two held, two guessed, neither in its place.
  ['llama', 'hello', '00110'],
])('against %s, %s is marked %s', (answer, guess, expected) => {
  expect(marks(answer, guess)).toEqual([...expected].map((mark) => SHORT[mark]));
});

test('a day ends when its word is guessed, and shows the word only then', () => {
  const day = new Played(wordy, { word: 'crane' });
  expect(day.view()).toEqual({ limit: 6, guesses: [], outcome: 'playing', answer: null });
  const missed = day.send('guess', { word: 'moist' }) as WordyBoard;
  expect(missed).toMatchObject({ outcome: 'playing', answer: null });
  expect(day.points()).toBeNull();
  const solved = day.send('guess', { word: 'crane' }) as WordyBoard;
  expect(solved).toMatchObject({ outcome: 'solved', answer: 'crane' });
  expect(day.points()).toBe(5);
});

test('six wrong guesses end the day with nothing scored', () => {
  const day = new Played(wordy, { word: 'crane' });
  for (let i = 0; i < 6; i++) {
    expect(day.points()).toBeNull();
    day.send('guess', { word: 'moist' });
  }
  expect(day.view()).toMatchObject({ outcome: 'missed', answer: 'crane' });
  expect(day.points()).toBe(0);
});

test('the last guess may still solve it, for a point', () => {
  const day = new Played(wordy, { word: 'crane' });
  for (let i = 0; i < 5; i++) day.send('guess', { word: 'moist' });
  day.send('guess', { word: 'crane' });
  expect(day.points()).toBe(1);
});

test.each(['cran', 'cranes', 'CRANE', 'bcdfg', 7, undefined])('%s is no guess', (word) => {
  expect(() => new Played(wordy, { word: 'crane' }).send('guess', { word })).toThrow('not_a_word');
});

test('a key shows the most any guess has told of its letter', () => {
  const guessed = (answer: string, ...words: string[]) =>
    letterMarks(words.map((word) => ({ word, marks: marks(answer, word) })));
  // Its first `l` is elsewhere, and the second not in the word.
  expect(guessed('slate', 'hello').get('l')).toBe('elsewhere');
  const known = guessed('slate', 'hello', 'slate', 'hello');
  expect(['e', 'l', 'h', 'q'].map((letter) => known.get(letter))).toEqual([
    'right',
    'right',
    'absent',
    undefined,
  ]);
});

test('typing fills five letters and no more, and takes the last one back', () => {
  expect(['C', 'r', '1', 'a', 'Shift', 'n', 'e', 's'].reduce(typing, '')).toBe('crane');
  expect(typing('crane', 'Backspace')).toBe('cran');
  expect(typing('', 'Backspace')).toBe('');
});

test('the list is built shorter and has the same words', () => {
  const list = readFileSync('src/games/wordy/guesses.txt', 'utf8');
  const short = shorten(list);
  const words = list.trim().split('\n');
  const ends = short.trim().split('\n');
  expect(ends.reduce((sum, { length }) => sum + (length - 2) / 3, 0)).toBe(words.length);
  for (const word of words.filter((_, i) => i % 20 === 0))
    for (const each of [word, [...word].reverse().join('')]) {
      expect(has(list, each)).toBe(words.includes(each));
      expect(has(short, each)).toBe(words.includes(each));
    }
});
