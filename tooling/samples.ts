/** Fills the database of a site on this machine with DSPs that don't exist, once, and prints how
 * to get in. `npm run dev` runs it. */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { LISTS } from '../tests/lists.ts';
import { dayAt, periodsOf } from '../src/worker/clock.ts';
import { lock } from '../src/worker/passwords.ts';
import { digest, token } from '../src/worker/tokens.ts';

const FILES = '.cloudflare/state/v3/d1/miniflare-D1DatabaseObject';
const PASSWORD = 'drivers24';
const DAY = 86_400_000;

const migrated = (file: DatabaseSync) =>
  !!file.prepare("SELECT 1 FROM sqlite_schema WHERE name='dsps'").get();
const db = readdirSync(FILES)
  .filter((name) => name.endsWith('.sqlite') && name !== 'metadata.sqlite')
  .map((name) => new DatabaseSync(`${FILES}/${name}`))
  .find(migrated);
if (!db) throw new Error('The database on this machine has no tables yet.');

/** The most a day of each game scores, as its server says. */
const MOST = { wordy: 6, huey: 500, vault: 10, categories: 100, slice: 500, pin_city: 500 };
/** What a very good round scores in each game that is played at any time. */
const GOOD = { stack_up: 100 };

/** Each DSP's code, name, station, whether it is verified, and its players, its owner first. */
const DSPS: [string, string, string, boolean, string][] = [
  [
    'NLLG',
    'Northline Logistics',
    'DNX4',
    true,
    'speedy42:Maria:Gomez boxedin:Devon:Reed backroads tina_t:Tina:Torres fourthstop:Andre:Moore vandiesel:Luis:Pena lunchbreak doorbell_dan:Dan:Kim mapleleaf:Priya:Shah quietstreet:Owen:Cole porchlight signhere:Noor:Ali',
  ],
  [
    'CRVO',
    'Crestview Couriers',
    'DNX4',
    true,
    'curbside_cam gravelroad sixam bigvanenergy leftatdoor thirdshift',
  ],
  ['SMTL', 'Summit Last Mile', 'DNX4', true, 'kbell routebeer snackstop jaywalker coldbrew'],
  ['RDGE', 'Ridgeway Delivery', 'DKL2', true, 'overeasy parkedcar tailgate northpaw bubblewrap'],
  ['MESA', 'Mesa Direct', 'DTR7', true, 'hopper zipcode marigold lasthouse earlybird tangerine'],
  ['PKWY', 'Parkway Parcel', 'DKL2', false, 'jrivera greenlight stopsign'],
  ['BLUR', 'Blue Ridge Runs', 'DTR7', false, 'sam_b hilltop creekside overpass'],
];

/** A number from 0 to 1 that is always the same for the same words. */
const chance = (...of: unknown[]) => {
  let hash = 7;
  for (const letter of of.join()) hash = (hash * 31 + letter.charCodeAt(0)) % 9973;
  return hash / 9973;
};

async function fill(now: number) {
  const add = (table: string, row: Record<string, string | number | null>) =>
    db!
      .prepare(
        `INSERT INTO ${table} (${Object.keys(row).join()})
         VALUES (${Object.keys(row)
           .map(() => '?')
           .join()})`,
      )
      .run(...Object.values(row)).lastInsertRowid as number;

  for (const [game, item, data] of LISTS) add('lists', { game: game!, item: item!, data: data! });
  const password = await lock(PASSWORD);
  const [today, month, all] = periodsOf(dayAt(now)) as [string, string, string];
  for (const [code, name, station, verified, listed] of DSPS) {
    const invite = `${code.toLowerCase()}23`;
    const dsp = add('dsps', { code, name, station, verified: +verified, invite, created_at: now });
    for (const [i, one] of listed.split(' ').entries()) {
      const [username = '', first = '', last = ''] = one.split(':');
      const player = add('players', {
        dsp,
        username,
        password,
        first_name: first,
        last_name: last,
        role: i ? (i === 3 ? 'manager' : 'player') : 'owner',
        email: i ? null : `${code.toLowerCase()}@dsp.example`,
        created_at: now - (12 - i) * 2 * DAY,
      });
      const overall = { [today]: 0, [month]: 0, [all]: 0 };
      for (const [game, most] of Object.entries(MOST)) {
        const streak = 1 + Math.floor(12 * chance(username, game, 'streak'));
        const played = 20 + Math.floor(20 * chance(username, game, 'played'));
        // The first of them has today still to play.
        const days = { [today]: +(username !== 'speedy42' && chance(username, game) > 0.4) };
        for (const [period, count] of Object.entries({ ...days, [month]: 14, [all]: played })) {
          const part = 0.4 + 0.6 * chance(username, game, period);
          const points = count * Math.round(most * part);
          const share = count * Math.round(100 * part);
          if (points) add('scores', { player, period, game, points, share });
          overall[period]! += share;
        }
        add('records', { player, game, played, streak, best_streak: streak + 5 });
      }
      for (const [game, good] of Object.entries(GOOD)) {
        const best = Math.round(good * (0.2 + 0.8 * chance(username, game)));
        // The day's is among the month's, and that among all.
        const parts = { [today]: 0.6, [month]: 0.85, [all]: 1 };
        for (const [period, part] of Object.entries(parts))
          if (period !== today || username !== 'speedy42')
            add('scores', { player, period, game, points: Math.round(best * part), share: 0 });
        add('records', { player, game, played: 40 });
      }
      for (const [period, share] of Object.entries(overall))
        if (share) add('scores', { player, period, game: 'overall', points: share, share });
      if (i === 4 && code !== 'BLUR')
        add('reports', { kind: 'username', dsp, player, created_at: now });
    }
  }
}

/** One of them as if it is on Dispatch, whose owner has come from its dashboard before and who
 * else has not. */
const LINKED = { id: 'northline', home: 'http://localhost:4100' };
const MEMBERS: [id: string, first: string, last: string, username: string | null][] = [
  ['maria', 'Maria', 'G', 'speedy42'],
  ['devon', 'Devon', 'R', 'boxedin'],
  ['joanna', 'Joanna', 'P', null],
];
function link(now: number) {
  db!
    .prepare(
      `INSERT INTO dispatch_dsps (id, dsp, is_on, is_told, code, name, station, home, said_at)
       SELECT ?, id, 1, 1, code, name, station, ?, ? FROM dsps WHERE code='NLLG'`,
    )
    .run(LINKED.id, LINKED.home, now);
  const add = db!.prepare(
    `INSERT INTO dispatch_members (dsp, member, player, here, first, last, owner, email)
     VALUES (?, ?, (SELECT id FROM players WHERE username=?), 1, ?, ?, ?, ?)`,
  );
  // They are called what Dispatch calls them.
  const call = db!.prepare('UPDATE players SET first_name=?, last_name=? WHERE username=?');
  for (const [i, [id, first, last, username]] of MEMBERS.entries()) {
    add.run(LINKED.id, id, username, first, last, i ? 0 : 1, i ? null : 'nllg@dsp.example');
    call.run(first, last, username);
  }
}

/** What this machine's site and whatever stands in for Dispatch both sign with. */
const VARS = '.dev.vars';
function secret() {
  const vars = existsSync(VARS) ? readFileSync(VARS, 'utf8') : '';
  const known = /^DISPATCH_SECRET=(.+)$/m.exec(vars)?.[1];
  if (known) return known;
  const made = token();
  writeFileSync(VARS, `${vars && vars.trimEnd() + '\n'}DISPATCH_SECRET=${made}\n`);
  return made;
}

const now = Date.now();
if (!db.prepare('SELECT 1 FROM dsps').get()) {
  db.exec('BEGIN');
  await fill(now);
  db.exec('COMMIT');
}
if (!db.prepare('SELECT 1 FROM dispatch_dsps').get()) link(now);
const opening = token();
db.prepare("INSERT INTO admins VALUES (?, 'opening', ?)").run(await digest(opening), now + DAY);
db.close();
console.log(`
  Sign in as speedy42 at NLLG, with the password ${PASSWORD}.
  The platform owner's page, once: /admin#${opening}

  NLLG is on Dispatch as the DSP ${LINKED.id}, its dashboard at ${LINKED.home}. A page of
  localhost may hold the site and give it tickets, signed with this machine's secret
  (src/worker/signed.ts): ${secret()}
  Its members: ${MEMBERS.map(([id, , , username]) => `${id} (${username ?? 'new'})`).join(', ')}.
`);
