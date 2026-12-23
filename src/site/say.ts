/** A whole number, as it is read: 1,280. Not by `Intl`, which takes a slow phone 70 ms to start. */
export const num = (n: number) => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/** A place: 1st, 22nd, 113th. */
export function nth(n: number) {
  const teen = n % 100 > 10 && n % 100 < 14;
  return num(n) + ((!teen && ['', 'st', 'nd', 'rd'][n % 10]) || 'th');
}

/** So many of something. */
export const many = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`;
