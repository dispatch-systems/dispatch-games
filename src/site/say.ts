/** A number, as it is read: 1,280. */
export const num = (n: number) => n.toLocaleString('en-US');

/** A place: 1st, 22nd, 113th. */
export function nth(n: number) {
  const teen = n % 100 > 10 && n % 100 < 14;
  return num(n) + ((!teen && ['', 'st', 'nd', 'rd'][n % 10]) || 'th');
}

/** So many of something. */
export const many = (n: number, one: string) => `${num(n)} ${one}${n === 1 ? '' : 's'}`;

/** A day of this year, or of another: Dec 4, or Dec 4, 2025. */
export function on(time: number) {
  const day = new Date(time);
  const now = new Date();
  if (day.toDateString() === now.toDateString()) return 'today';
  const year = day.getFullYear() === now.getFullYear() ? undefined : 'numeric';
  return day.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year });
}
