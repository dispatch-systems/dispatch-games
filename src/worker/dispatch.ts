import type { Sent } from '../games/daily.ts';
import { GAMES } from '../games/index.ts';
import { DAILY } from '../games/servers.ts';
import { coded, INVITE } from './accounts.ts';
import { standingOf, standingReads } from './boards.ts';
import { dayAt } from './clock.ts';
import { Fault } from './fault.ts';
import * as names from './names.ts';
import { progressOf } from './plays.ts';
import { short } from './tokens.ts';

/** How a DSP on Dispatch is here. `waiting` is that another has its short code, which it may be. */
type State = 'linked' | 'waiting' | 'off';

/** Which DSP here the one ?1 on Dispatch is. */
const HERE = '(SELECT dsp FROM dispatch_dsps WHERE id=?1)';
const list = (values: unknown) => JSON.stringify(values);

/** A short code like `code` that nobody has, here or on Dispatch. */
export async function codeLike(db: D1Database, code: string) {
  const base = code.slice(0, 13);
  const { results } = await db
    .prepare(
      `SELECT code FROM dsps WHERE code LIKE ?1 UNION SELECT code FROM dispatch_codes
       WHERE code LIKE ?1 UNION SELECT code FROM dispatch_dsps WHERE code LIKE ?1`,
    )
    .bind(`${base}%`)
    .all<{ code: string }>();
  const had = new Set(results.map((row) => row.code));
  let next = 2;
  while (had.has(`${base}${next}`)) next++;
  return `${base}${next}`;
}

/** Has the DSP that has a short code go by one like it. */
const giveUp = async (db: D1Database, dsp: number, code: string) =>
  db
    .prepare('UPDATE dsps SET code=? WHERE id=? AND code=?')
    .bind(await codeLike(db, code), dsp, code);

interface Told {
  dsp: number | null;
  is_on: 0 | 1;
  code: string;
  /** Its short code here, and whether the rest of it is as Dispatch has it. */
  had: string | null;
  same: 0 | 1 | null;
  /** Another DSP here that has its short code. Where that is linked too, which one it is there and
   * what short code it is to have. */
  holder: number | null;
  rival: string | null;
  wants: string | null;
}

/** Makes a DSP here what Dispatch last said it is, as far as it can be. A short code that another
 * linked one is about to leave is theirs already, so any number may trade theirs at once. */
export async function settle(db: D1Database, id: string, now: number): Promise<State> {
  const told = await db
    .prepare(
      `SELECT told.dsp, told.is_on, told.code, mine.code AS had, mine.wanted IS NULL
         AND (mine.name, mine.station)=(told.name, told.station) AS same,
         holder.id AS holder, rival.id AS rival, rival.code AS wants
       FROM dispatch_dsps told LEFT JOIN dsps mine ON mine.id=told.dsp
       LEFT JOIN dsps holder ON holder.code=told.code AND holder.id IS NOT told.dsp
       LEFT JOIN dispatch_dsps rival ON rival.dsp=holder.id AND rival.is_on=1
       WHERE told.id=?`,
    )
    .bind(id)
    .first<Told>();
  if (!told?.is_on) return 'off';
  const { dsp, code, had, same, holder, rival } = told;
  const isLeaving = rival !== null && told.wants !== code;
  const isFree = holder === null || isLeaving;
  const writes = isLeaving ? [await giveUp(db, holder!, code)] : [];
  if (dsp !== null && (!same || (isFree && had !== code)))
    writes.push(
      db
        .prepare(
          `UPDATE dsps SET (name, station, wanted)=(told.name, told.station, NULL)
             ${isFree ? ', code=told.code' : ''}
           FROM dispatch_dsps told WHERE told.id=? AND dsps.id=told.dsp`,
        )
        .bind(id),
    );
  if (dsp === null && isFree) {
    const invite = short(INVITE);
    writes.push(
      db
        .prepare(
          `INSERT INTO dsps (code, name, station, verified, invite, created_at)
           SELECT code, name, station, 1, ?2, ?3 FROM dispatch_dsps
           WHERE id=?1 AND is_on=1 AND dsp IS NULL`,
        )
        .bind(id, invite, now),
      db
        .prepare(
          `UPDATE dispatch_dsps SET dsp=(SELECT id FROM dsps WHERE invite=?2)
           WHERE id=?1 AND dsp IS NULL`,
        )
        .bind(id, invite),
    );
  }
  if (writes.length) {
    try {
      await coded(db.batch(writes));
    } catch (failure) {
      // Someone else got the code meanwhile.
      if (failure instanceof Fault) return 'waiting';
      throw failure;
    }
  }
  if (isLeaving) await settle(db, rival, now);
  if (had !== null && isFree && had !== code) await settleFreed(db, now);
  return isFree ? 'linked' : 'waiting';
}

/** Settles those who waited for a short code that nobody has any more. */
async function settleFreed(db: D1Database, now: number) {
  const { results } = await db
    .prepare(
      `SELECT id FROM dispatch_dsps told
       WHERE is_on=1 AND NOT EXISTS (SELECT 1 FROM dsps WHERE code=told.code)`,
    )
    .all<{ id: string }>();
  for (const { id } of results) await settle(db, id, now);
}

/** The players here who are the members ?2 of a DSP. One who has moved to another since isn't. */
const THEIRS = `players.dsp=${HERE} AND players.id IN (
  SELECT player FROM dispatch_members
  WHERE dsp=?1 AND member IN (SELECT value FROM json_each(?2))
)`;

/** Has members be called what Dispatch now calls them, and the new owners among them be managers. The
 * first of its owners there to come here is the DSP's, whoever was. */
export function asTold(db: D1Database, id: string, members: string[], owners: string[]) {
  const first = `(SELECT player.id FROM dispatch_members member
    JOIN players player ON player.id=member.player
    WHERE member.dsp=?1 AND member.owner=1 AND player.dsp=${HERE} AND player.removed_at IS NULL
    ORDER BY player.role='owner' DESC, member.arrived_at, player.id LIMIT 1)`;
  return [
    // An address lets whoever has it set a password, so an owner has no other than Dispatch's, and
    // two at a DSP never have the same one.
    db
      .prepare(
        `UPDATE players SET first_name=member.first, last_name=member.last,
           email=CASE WHEN member.owner=0 THEN players.email WHEN EXISTS (
             SELECT 1 FROM players other WHERE other.email=member.email
               AND other.dsp=players.dsp AND other.id<>players.id
           ) THEN NULL ELSE member.email END
         FROM dispatch_members member
         WHERE member.dsp=?1 AND member.player=players.id AND ${THEIRS}`,
      )
      .bind(id, list(members)),
    db
      .prepare(
        `UPDATE players SET role='manager' WHERE role='player' AND ${THEIRS}
         AND EXISTS (SELECT 1 FROM dispatch_members WHERE player=players.id AND owner=1)`,
      )
      .bind(id, list(owners)),
    db
      .prepare(
        `UPDATE players SET role='manager' WHERE dsp=${HERE} AND role='owner' AND id<>${first}`,
      )
      .bind(id),
    db.prepare(`UPDATE players SET role='owner' WHERE id=${first} AND role<>'owner'`).bind(id),
  ];
}

/** Someone at a DSP, as Dispatch says they are. */
interface Mate {
  member: string;
  first: string;
  last: string;
  owner: 0 | 1;
  email: string | null;
}
type KeptMate = Mate & { here: 0 | 1 };
const SAID = ['first', 'last', 'owner', 'email'] as const;

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function mateSaid(sent: unknown): Mate {
  const { id, first, last, owner, email } = sent as Sent;
  if (!text(id)) throw new Fault('invalid', 400);
  const isOwner = owner === true;
  return {
    member: text(id),
    first: names.personShown(first),
    last: names.personShown(last),
    owner: isOwner ? 1 : 0,
    email: isOwner ? names.emailShown(email) : null,
  };
}

/** Writes what differs from the members `kept` of a DSP, where these are all there are. Whoever is no
 * longer among them is taken off the DSP and signed out. Where they weren't `told` for a while, all
 * of it is written again. */
function tellMembers(
  db: D1Database,
  id: string,
  said: Mate[],
  { kept, told }: { kept: KeptMate[]; told: boolean },
  now: number,
) {
  const before = new Map(kept.map((mate) => [mate.member, mate]));
  const still = new Set(said.map(({ member }) => member));
  const all = (which: Mate[]) => which.map(({ member }) => member);
  const left = all(kept.filter(({ member, here }) => here && !still.has(member)));
  const back = said.filter(({ member }) => !before.get(member)?.here);
  const changed = said.filter((mate) => {
    const was = before.get(mate.member);
    return !told || !was?.here || SAID.some((each) => was[each] !== mate[each]);
  });
  if (!changed.length && !left.length) return [];
  const made = changed.filter(({ member, owner }) => owner && !(told && before.get(member)?.owner));
  const unmade = changed.filter(({ member, owner }) => !owner && before.get(member)?.owner);

  const each = (write: string, members: string[]) => db.prepare(write).bind(id, list(members));
  return [
    each(`DELETE FROM sessions WHERE player IN (SELECT id FROM players WHERE ${THEIRS})`, left),
    db
      .prepare(
        `UPDATE players SET removed_at=?3, role='player', email=NULL
         WHERE removed_at IS NULL AND ${THEIRS}`,
      )
      .bind(id, list(left), now),
    each(
      `UPDATE dispatch_members SET here=0, first='', last='', owner=0, email=NULL
       WHERE dsp=?1 AND member IN (SELECT value FROM json_each(?2))`,
      left,
    ),
    db
      .prepare(
        `INSERT INTO dispatch_members (dsp, member, here, first, last, owner, email)
         SELECT ?1, value->>'member', 1, value->>'first', value->>'last', value->>'owner',
           value->>'email' FROM json_each(?2) WHERE true
         ON CONFLICT DO UPDATE SET (here, first, last, owner, email)
           =(1, excluded.first, excluded.last, excluded.owner, excluded.email)`,
      )
      .bind(id, list(changed)),
    each(`UPDATE players SET removed_at=NULL WHERE ${THEIRS}`, all(back)),
    each(`UPDATE players SET role='player', email=NULL WHERE ${THEIRS}`, all(unmade)),
    ...asTold(db, id, all(changed), all(made)),
  ];
}

/** Notes that a DSP's people are as Dispatch said `at` a time. Where it has said something since, it
 * fails the batch it is in, by what `is_told` may be. */
const noteTold = (db: D1Database, id: string, at: number) =>
  db.prepare('UPDATE dispatch_dsps SET is_told=iif(said_at=?, 1, 2) WHERE id=?').bind(at, id);
const isSince = (failure: unknown) =>
  failure instanceof Error && failure.message.includes('CHECK constraint failed');

/** Takes in how a DSP on Dispatch now is, and says what came of it. */
export async function sync(db: D1Database, sent: Sent, now: number): Promise<{ state: State }> {
  const { dsp, on, members, gone, at } = sent as Sent & { dsp?: Sent; at: number };
  const id = text(dsp?.id);
  if (!dsp || !id) throw new Fault('invalid', 400);
  if (gone === true) return end(db, id, at, now);
  if (!Array.isArray(members)) throw new Fault('invalid', 400);
  const code = names.codeSaid(dsp.code);
  const said = [code, names.dspShown(dsp.name, code), names.stationShown(dsp.station)];
  const mates = members.map(mateSaid);
  const [written, kept] = await db.batch([
    db
      .prepare(
        `INSERT INTO dispatch_dsps (id, is_on, code, name, station, home, said_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT DO UPDATE SET (is_on, is_told, code, name, station, home, said_at)
           =(excluded.is_on, is_told AND excluded.is_on, excluded.code, excluded.name,
             excluded.station, excluded.home, excluded.said_at)
         WHERE said_at<=excluded.said_at RETURNING is_told`,
      )
      .bind(id, Number(on === true), ...said, names.homeSaid(dsp.home), at),
    db
      .prepare('SELECT member, here, first, last, owner, email FROM dispatch_members WHERE dsp=?')
      .bind(id),
  ]);
  const state = await settle(db, id, now);
  const [news] = written!.results as { is_told: 0 | 1 }[];
  // Something it said later was here first. While Games is off everyone stays as they are.
  if (!news || on !== true) return { state };
  const last = { kept: kept!.results as unknown as KeptMate[], told: !!news.is_told };
  const writes = tellMembers(db, id, mates, last, now);
  if (writes.length || !last.told)
    await db.batch([noteTold(db, id, at), ...writes]).catch((failure: unknown) => {
      if (!isSince(failure)) throw failure;
    });
  return { state };
}

/** Deletes what a DSP that is gone from Dispatch was here, unless it was no longer linked. That it is
 * gone is kept a while, for what was said before that and comes after. */
async function end(db: D1Database, id: string, at: number, now: number): Promise<{ state: State }> {
  const isNews = 'id=?1 AND said_at<=?2';
  await db.batch([
    db
      .prepare(
        `DELETE FROM dsps WHERE id=(SELECT dsp FROM dispatch_dsps WHERE ${isNews} AND is_on=1)`,
      )
      .bind(id, at),
    db
      .prepare(
        `DELETE FROM dispatch_members
         WHERE dsp=?1 AND EXISTS (SELECT 1 FROM dispatch_dsps WHERE ${isNews})`,
      )
      .bind(id, at),
    db
      .prepare(
        `DELETE FROM moves WHERE dsp=?1
         AND NOT EXISTS (SELECT 1 FROM dispatch_dsps WHERE id=?1 AND said_at>?2)`,
      )
      .bind(id, at),
    db
      .prepare(
        `INSERT INTO dispatch_dsps (id, is_on, code, name, station, home, said_at)
         VALUES (?, 0, '', '', '', '', ?)
         ON CONFLICT DO UPDATE SET (dsp, is_on, is_told, code, name, station, home, said_at)
           =(NULL, 0, 0, '', '', '', '', excluded.said_at)
         WHERE said_at<=excluded.said_at`,
      )
      .bind(id, at),
  ]);
  await settleFreed(db, now);
  return { state: 'off' };
}

/** Keeps the short codes of every DSP on Dispatch for them. */
export async function reserve(db: D1Database, { codes }: Sent) {
  if (!Array.isArray(codes)) throw new Fault('invalid', 400);
  const all = list(codes.map(names.codeSaid));
  await db.batch([
    db
      .prepare('DELETE FROM dispatch_codes WHERE code NOT IN (SELECT value FROM json_each(?))')
      .bind(all),
    db
      .prepare(
        `INSERT INTO dispatch_codes (code) SELECT value FROM json_each(?) WHERE true
         ON CONFLICT DO NOTHING`,
      )
      .bind(all),
  ]);
}

const covers = import.meta.glob<string>('../games/*/cover.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});
const DAILIES = GAMES.filter(({ id }) => Object.hasOwn(DAILY, id)).map(({ id, name, color }) => {
  const cover = `data:image/svg+xml,${encodeURIComponent(covers[`../games/${id}/cover.svg`]!)}`;
  return { id, name, color, cover };
});

/** How far a member is with today's games, and where their DSP stands. */
export async function progress(db: D1Database, { dsp, member }: Sent, now: number) {
  const day = dayAt(now);
  const who = [text(dsp), text(member)];
  const [linked, plays, hidden, teams] = await db.batch([
    db.prepare('SELECT dsp FROM dispatch_dsps WHERE id=? AND is_on=1').bind(who[0]),
    db
      .prepare(
        // One who has moved to another DSP since, or was removed, has none at this one.
        `SELECT game, play, points FROM plays WHERE day=?3 AND player=(
           SELECT player.id FROM dispatch_members member JOIN players player ON player.id=member.player
           WHERE member.dsp=?1 AND member.member=?2 AND member.here=1
             AND player.dsp=${HERE} AND player.removed_at IS NULL
         )`,
      )
      .bind(...who, day),
    db.prepare('SELECT game FROM hidden'),
    standingReads(db, day),
  ]);
  const here = (linked!.results[0] as { dsp: number | null } | undefined)?.dsp;
  if (!here) throw new Fault('no_dsp', 404);
  const played = plays!.results as { game: string; play: string; points: number | null }[];
  const off = (hidden!.results as { game: string }[]).map(({ game }) => game);
  const games = DAILIES.filter(({ id }) => !off.includes(id)).map((game) => {
    const found = played.find((each) => each.game === game.id);
    return {
      ...game,
      progress: found ? progressOf(game.id, JSON.parse(found.play), found.points) : 0,
    };
  });
  return { games, ...(await standingOf(db, here, day, now, teams!)) };
}
