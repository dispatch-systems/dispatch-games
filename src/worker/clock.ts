/** Where a day turns, at midnight, for everyone wherever they are. */
const ZONE = 'America/Los_Angeles';
const DAY = 86_400_000;
const HOUR = 3_600_000;

const calendar = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE });
const hour = new Intl.DateTimeFormat('en-US', {
  timeZone: ZONE,
  hour: 'numeric',
  hourCycle: 'h23',
});

/** The games' day at a moment, YYYY-MM-DD. */
export const dayAt = (now: number) => calendar.format(now);

/** `count` days after `day`, or before it. */
export const daysFrom = (day: string, count: number) =>
  new Date(Date.parse(day) + count * DAY).toISOString().slice(0, 10);

/** When `day` ends: midnight Pacific is 7 or 8 hours into the next day's UTC. */
export function endOf(day: string) {
  const next = Date.parse(day) + DAY;
  const early = next + 7 * HOUR;
  return hour.format(early) === '00' ? early : early + HOUR;
}

/** The periods a day's points count in: the day, its month, and all time. */
export const periodsOf = (day: string) => [day, day.slice(0, 7), 'all'];
