import type { Player } from '../api.ts';
import type { Sent } from '../games/daily.ts';
import { ANYTIME, DAILY } from '../games/servers.ts';
import * as accounts from './accounts.ts';
import * as admin from './admin.ts';
import * as arrivals from './arrivals.ts';
import { boardReads, leaderboard } from './boards.ts';
import * as dispatch from './dispatch.ts';
import { checkCode, sendCode } from './emails.ts';
import { Fault } from './fault.ts';
import { health } from './health.ts';
import { lineOf, within } from './limits.ts';
import * as names from './names.ts';
import * as managing from './players.ts';
import { move, moveReads, today, todayReads } from './plays.ts';
import { json } from './respond.ts';
import { finish, finishReads, start, startReads } from './rounds.ts';
import {
  holderOf,
  NO_COOKIES,
  signedIn,
  signIn,
  signOut,
  type Known,
  type Who,
} from './session.ts';

/** A request, and what its address says. */
export interface Asked {
  env: Env;
  db: D1Database;
  request: Request;
  now: number;
  /** The parts of the address its route leaves open. */
  params: Record<string, string>;
  /** What it says, which nothing has checked. */
  sent: Sent;
  /** What answering it costs, as `COSTS` has it. */
  cost: number;
}
type Answer = (asked: Asked) => Promise<unknown>;
/** `read` is what the route's `Reads` asked the database for. */
type PlayerAnswer = (asked: Asked & { player: Player; read: D1Result[] }) => Promise<unknown>;
/** What an answer needs that can be read before anyone knows who asks. */
type Reads = (asked: Asked, who: Who) => D1PreparedStatement[];

/** Answers whoever is signed in, someone removed from their DSP too. */
const signed =
  (answer: PlayerAnswer, reads: Reads = () => []): Answer =>
  async (asked) => {
    const { env, db, request, now, cost } = asked;
    // Before anything is read, which is most of what a request costs.
    await within(env.PLAYER, holderOf(request), cost);
    const { player, read, renew } = await signedIn(db, request, now, (who) => reads(asked, who));
    const answered = await answer({ ...asked, player, read });
    return answered instanceof Response ? answered : json(answered ?? {}, { cookies: renew });
  };

/** Answers a DSP's players alone. */
const playing = (answer: PlayerAnswer, reads?: Reads) =>
  signed(async (asked) => {
    if (asked.player.removed) throw new Fault('removed', 403, { me: asked.player });
    return answer(asked);
  }, reads);

/** Signs someone in and gives them their day, which they would ask for next. `gone` is what else the
 * browser no longer holds. */
async function letIn({ db, now }: Asked, known: Known, gone: string[] = []) {
  const reads = (who: Who) => todayReads(db, who, now);
  const { player, read, cookies } = await signIn(db, known, now, reads);
  // They are signed in whatever comes of it, and then ask for it themselves.
  const day = player.removed ? {} : await today(db, player, now, read).catch(() => ({}));
  return json(day, { cookies: [...cookies, ...gone] });
}
/** The same for whoever `answer` names. */
const signing =
  (answer: (asked: Asked) => Promise<Known>): Answer =>
  async (asked) =>
    letIn(asked, await answer(asked));
/** The same for whoever is at a dashboard. The last one there may have been the platform owner. */
const arriving =
  (answer: (asked: Asked) => Promise<Known>): Answer =>
  async (asked) =>
    letIn(asked, await answer(asked), [admin.NO_COOKIE]);

/** Answers the platform owner alone. */
const owning =
  (answer: Answer): Answer =>
  async (asked) => {
    await admin.only(asked.db, asked.request, asked.now);
    return answer(asked);
  };

/** The game an address names, where it is one that is played at any time. */
function anytime(game = '') {
  if (!Object.hasOwn(ANYTIME, game)) throw new Fault('not_found', 404);
  return game;
}

/** What sending an email costs, in the same as `COSTS`. */
const AN_EMAIL = 2000;

/** Every address the API answers, by method. */
const ROUTES = {
  'GET /api/health': ({ db }) => health(db),

  // Playing.
  'GET /api/today': playing(
    ({ db, player, now, read }) => today(db, player, now, read),
    ({ db, now }, who) => todayReads(db, who, now),
  ),
  'POST /api/games/:game/:move': playing(
    ({ db, player, now, params, sent, read }) => {
      const { game = '', move: name = '' } = params;
      if (!Object.hasOwn(DAILY, game) || !Object.hasOwn(DAILY[game]!.moves, name))
        throw new Fault('not_found', 404);
      return move(db, player, { game, name }, sent, now, read);
    },
    ({ db, now, params }, who) => moveReads(db, who, params.game!, now),
  ),
  'POST /api/rounds/:game/start': playing(
    ({ db, player, now, params, read }) => start(db, player, anytime(params.game), now, read),
    ({ db, params }, who) => startReads(db, who, params.game!),
  ),
  'POST /api/rounds/:game/finish': playing(
    ({ db, player, now, params, sent, read }) =>
      finish(db, player, anytime(params.game), sent, now, read),
    ({ db, now, params }, who) => finishReads(db, who, params.game!, now),
  ),
  'GET /api/boards/:who/:game/:period': playing(
    ({ db, player, params, now, read }) => leaderboard(db, player, params, now, read),
    ({ db, params, now }, who) => boardReads(db, who, params, now),
  ),

  // Signing in, and getting an account to.
  'POST /api/sign-in': signing(({ db, sent, now }) => accounts.whose(db, sent, now)),
  'POST /api/join': signing(({ db, sent, now }) => accounts.join(db, sent, now)),
  'POST /api/claim': signing(({ db, sent, now }) => accounts.claim(db, sent, now)),
  'POST /api/claim/check': ({ db, sent }) => accounts.checkDsp(db, sent),
  'POST /api/claim/dispute': ({ db, sent, now }) => accounts.dispute(db, sent, now),
  'GET /api/dsps/:code': async ({ db, params }) => {
    const { code, name, station } = await accounts.dspByCode(db, params.code);
    return { code, name, station };
  },
  'GET /api/dsps/:code/:invite': async ({ db, params }) => {
    const { id, code, name, station } = await accounts.invitedTo(db, params.invite);
    return { id, code, name, station };
  },
  'POST /api/email': async ({ env, request, sent, now }) => {
    const address = names.email(sent);
    // Counted apart, or whoever asks again and again would keep everyone beside them out.
    await within(env.ADDRESS, `${lineOf(request)} email`, AN_EMAIL);
    await sendCode(env, address, now);
  },
  'POST /api/email/check': async ({ db, sent, now }) => {
    const address = names.email(sent);
    const pass = await checkCode(db, address, String(sent.code).replace(/\D/g, ''), now);
    return { pass, dsps: await accounts.claimedBy(db, address) };
  },
  'POST /api/email/reset': signing(({ db, sent, now }) => accounts.resetByEmail(db, sent, now)),
  'GET /api/resets/:token': async ({ db, params, now }) => {
    const { username, code, name } = await accounts.resetting(db, params.token!, now);
    return { username, code, name };
  },
  'POST /api/resets/:token': signing(({ db, params, sent, now }) =>
    accounts.resetByLink(db, params.token!, sent, now),
  ),

  // Coming from a dashboard, whose tickets are signed.
  'POST /api/dispatch/enter': async (asked) => {
    const { env, db, sent, now } = asked;
    const entered = await arrivals.enter(db, env.DISPATCH_SECRET!, sent, now);
    // Whoever was there before is signed out, whichever of them it was.
    if ('known' in entered) return letIn(asked, entered.known, [admin.NO_COOKIE]);
    if ('arrival' in entered) return json(entered, { cookies: [...NO_COOKIES, admin.NO_COOKIE] });
    return json({ admin: true }, { cookies: [...NO_COOKIES, entered.cookie] });
  },
  'POST /api/dispatch/join': arriving(({ env, db, sent, now }) =>
    arrivals.join(db, env.DISPATCH_SECRET!, sent, now),
  ),
  'POST /api/dispatch/connect': arriving(({ env, db, sent, now }) =>
    arrivals.connect(db, env.DISPATCH_SECRET!, sent, now),
  ),

  // A player's own account.
  'POST /api/sign-out': async ({ db, request }) => {
    await signOut(db, request);
    return json({}, { cookies: NO_COOKIES });
  },
  'POST /api/move': signed(({ db, player, sent, now }) => accounts.move(db, player, sent, now)),
  'POST /api/me': playing(({ db, player, sent, now }) => accounts.rename(db, player, sent, now)),
  'POST /api/me/password': playing(async ({ db, player, sent, now }) => {
    const known = await accounts.changePassword(db, player, sent, now);
    const { cookies } = await signIn(db, known, now);
    return json({}, { cookies });
  }),
  'POST /api/me/delete': signed(async ({ db, player, sent, now }) => {
    await accounts.leave(db, player, sent, now);
    return json({}, { cookies: NO_COOKIES });
  }),

  // What a DSP's owner and managers do.
  'GET /api/players': playing(({ db, player }) => managing.players(db, player)),
  'POST /api/players/:id/username': playing(({ db, player, params, sent, now }) =>
    managing.renamePlayer(db, player, params.id, sent, now),
  ),
  'POST /api/players/:id/role': playing(({ db, player, params, sent }) =>
    managing.setRole(db, player, params.id, sent),
  ),
  'POST /api/players/:id/owner': playing(({ db, player, params, sent, now }) =>
    managing.handOver(db, player, params.id, sent, now),
  ),
  'POST /api/players/:id/remove': playing(({ db, player, params, now }) =>
    managing.removePlayer(db, player, params.id, now),
  ),
  'POST /api/players/:id/reset': playing(({ db, player, params, now }) =>
    managing.resetLink(db, player, params.id, now),
  ),
  'POST /api/invite': playing(({ db, player }) => managing.replaceInvite(db, player)),
  'POST /api/dsp': playing(({ db, player, sent }) => managing.editDsp(db, player, sent)),
  'POST /api/dsp/delete': playing(async ({ db, player, sent, now }) => {
    await managing.deleteDsp(db, player, sent, now);
    return json({}, { cookies: NO_COOKIES });
  }),

  // What the platform owner does.
  'POST /api/admin/open': async ({ db, sent, now }) =>
    json({}, { cookies: [await admin.open(db, sent, now)] }),
  'GET /api/admin': owning(({ db, now }) => admin.overview(db, now)),
  'POST /api/admin/dsps/:id/verified': owning(({ db, params, sent, now }) =>
    admin.verify(db, params.id, sent, now),
  ),
  'POST /api/admin/dsps/:id/wanted': owning(({ db, params, sent, now }) =>
    admin.answerWanted(db, params.id, sent, now),
  ),
  'POST /api/admin/dsps/:id/code': owning(({ db, params, sent, now }) =>
    admin.recode(db, params.id, sent, now),
  ),
  'GET /api/admin/dsps/:id/players': owning(({ db, params }) => admin.playersAt(db, params.id)),
  'POST /api/admin/dispatch/:id': owning(({ db, params, sent, now }) =>
    admin.link(db, params.id!, sent, now),
  ),
  'POST /api/admin/players/:id/username': owning(({ db, params, sent, now }) =>
    admin.rename(db, params.id, sent, now),
  ),
  'POST /api/admin/players/:id/reset': owning(({ db, params, now }) =>
    admin.reset(db, params.id, now),
  ),
  'POST /api/admin/games/:game': owning(({ db, params, sent, now }) =>
    admin.show(db, params.game!, sent, now),
  ),
  'POST /api/admin/reports/:id': owning(({ db, params, sent, now }) =>
    admin.settle(db, params.id, sent, now),
  ),
} satisfies Record<string, Answer>;

/** What Dispatch's own server asks, each request signed. */
const BY_DISPATCH = {
  'POST /api/dispatch/sync': ({ db, sent, now }) => dispatch.sync(db, sent, now),
  'POST /api/dispatch/codes': ({ db, sent }) => dispatch.reserve(db, sent),
  'POST /api/dispatch/progress': ({ db, sent, now }) => dispatch.progress(db, sent, now),
} satisfies Record<string, Answer>;

/** What answering costs, in the cheapest requests there are, which the rest are. One address may ask
 * for so much a minute, and so may one player, as cloudflare.config.ts says. */
const COSTS: Record<string, number> = {
  // A password takes long to check or to keep, so that guessing one does.
  'POST /api/sign-in': 20,
  'POST /api/join': 20,
  'POST /api/claim': 20,
  'POST /api/email/reset': 20,
  'POST /api/resets/:token': 20,
  'POST /api/me/password': 40,
  'POST /api/me/delete': 20,
  'POST /api/players/:id/owner': 20,
  'POST /api/dsp/delete': 20,
  // These cost little, but anyone may guess with them.
  'POST /api/claim/check': 20,
  'POST /api/claim/dispute': 20,
  'GET /api/dsps/:code': 20,
  'GET /api/dsps/:code/:invite': 10,
  'POST /api/email/check': 20,
  'GET /api/resets/:token': 20,
  'POST /api/admin/open': 20,
  'POST /api/dispatch/connect': 20,
  // These read everyone at a DSP.
  'GET /api/today': 10,
  'GET /api/boards/:who/:game/:period': 5,
  'GET /api/players': 5,
  // And these write.
  'POST /api/games/:game/:move': 5,
  'POST /api/dispatch/enter': 10,
  'POST /api/dispatch/join': 10,
  'POST /api/rounds/:game/start': 2,
  'POST /api/rounds/:game/finish': 5,
  'POST /api/move': 10,
  'POST /api/me': 10,
  'POST /api/players/:id/username': 10,
  'POST /api/players/:id/role': 5,
  'POST /api/players/:id/remove': 5,
  'POST /api/players/:id/reset': 5,
  'POST /api/invite': 5,
  'POST /api/dsp': 5,
} satisfies Partial<Record<keyof typeof ROUTES, number>>;

/** The route a method and an address name, with the parts it leaves open. */
export function find(asked: string) {
  const given = asked.split('/');
  for (const [route, answer] of Object.entries({ ...ROUTES, ...BY_DISPATCH })) {
    const parts = route.split('/');
    const open = (part: string) => part.startsWith(':');
    if (parts.length !== given.length) continue;
    if (!parts.every((part, i) => open(part) || part === given[i])) continue;
    const params = parts.flatMap((part, i) => (open(part) ? [[part.slice(1), given[i]!]] : []));
    return {
      answer,
      params: Object.fromEntries(params) as Record<string, string>,
      cost: COSTS[route] ?? 1,
      byDispatch: route in BY_DISPATCH,
    };
  }
  return undefined;
}
