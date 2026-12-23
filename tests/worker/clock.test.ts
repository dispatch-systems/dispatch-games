import { expect, test } from 'vitest';
import { dayAt, daysFrom, endOf } from '../../src/worker/clock.ts';

test('a day turns at midnight Pacific', () => {
  expect(dayAt(Date.parse('2030-01-02T07:59:59Z'))).toBe('2030-01-01');
  expect(dayAt(Date.parse('2030-01-02T08:00:00Z'))).toBe('2030-01-02');
  expect(dayAt(Date.parse('2030-07-02T06:59:59Z'))).toBe('2030-07-01');
  expect(dayAt(Date.parse('2030-07-02T07:00:00Z'))).toBe('2030-07-02');
});

test.each([
  ['2030-01-01', '2030-01-02T08:00:00Z'],
  ['2030-07-01', '2030-07-02T07:00:00Z'],
  // The clocks change at 2 in the morning of these.
  ['2030-03-09', '2030-03-10T08:00:00Z'],
  ['2030-03-10', '2030-03-11T07:00:00Z'],
  ['2030-11-02', '2030-11-03T07:00:00Z'],
  ['2030-11-03', '2030-11-04T08:00:00Z'],
])('%s ends at %s', (day, end) => {
  expect(new Date(endOf(day)).toISOString()).toBe(end.replace('Z', '.000Z'));
  expect(dayAt(endOf(day))).toBe(daysFrom(day, 1));
  expect(dayAt(endOf(day) - 1)).toBe(day);
});

test('days are counted over the end of a month and a year', () => {
  expect(daysFrom('2030-12-31', 1)).toBe('2031-01-01');
  expect(daysFrom('2030-03-01', -1)).toBe('2030-02-28');
});
