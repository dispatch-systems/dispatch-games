// Made once: `toLocaleString` can make its own each time, which takes longer than all it is for.
const numbers = new Intl.NumberFormat('en-US');

/** A number, as it is read: 1,280. */
export const num = (n: number) => numbers.format(n);

/** A place: 1st, 22nd, 113th. */
export function nth(n: number) {
  const teen = n % 100 > 10 && n % 100 < 14;
  return num(n) + ((!teen && ['', 'st', 'nd', 'rd'][n % 10]) || 'th');
}

/** So many of something. */
export const many = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`;
