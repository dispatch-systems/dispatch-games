import { bindings, defineConfig, triggers } from 'cf/config';
import * as entrypoint from './src/worker/index.ts' with { type: 'cf-worker' };

// One Worker serves the whole site: the files Vite builds, which cost nothing to serve, and the
// API in src/worker/, which alone runs code. Every address but the API's gets the page.
//
// The local database's ID, as `npm run dev` names it: Cloudflare has none by it.
const LOCAL = '10ca1000-0000-4000-8000-000000000000';

// The mode picks the site: `dev` is the test site, and a build without one is the live site. Each
// has a database of its own.
const databases: Record<string, Parameters<typeof bindings.d1>[0]> = {
  dev: { id: '9e313540-dd8d-402d-86ad-b429a162af57' },
  // The live site's isn't made yet, so it has no ID and a deploy of it fails.
  production: { name: 'dispatch-games' },
  // On this machine alone: `npm run dev`, and the tests.
  development: { id: LOCAL },
  test: { id: LOCAL },
};

export default defineConfig(({ mode }) => ({
  worker: {
    name: mode === 'dev' ? 'dispatch-games-dev' : 'dispatch-games',
    entrypoint,
    compatibilityDate: '2026-12-17',
    // For Node's scrypt, which passwords are kept by.
    compatibilityFlags: ['nodejs_compat'],
    assets: {
      notFoundHandling: 'single-page-application',
      runWorkerFirst: ['/api/*'],
    },
    // Beside the database, which each request asks more than once, in the west of the US.
    placement: { region: 'aws:us-west-1' },
    // A little after midnight Pacific, in winter and in summer.
    triggers: [triggers.scheduled({ schedule: '10 8 * * *' })],
    // Its address is a domain of its own, set on Cloudflare.
    workersDev: false,
    previewUrls: false,
    // Failures, and not a line for each request: those cost more than the requests do, and hold
    // the players' IP addresses.
    observability: { logs: { enabled: true, invocationLogs: false }, issues: { enabled: true } },
    env: {
      DB: bindings.d1(databases[mode ?? 'production']),
      EMAIL: bindings.sendEmail(),
      // The address codes are sent from, on a domain Cloudflare sends email for. Without one the
      // site sends none, and nobody can claim a DSP.
      MAIL_FROM: bindings.text<string>(process.env.MAIL_FROM ?? ''),
      // What Dispatch signs with, so it can have its DSPs and their people here. A deploy fails where
      // the secret it declares isn't set, so a site that is to have it says so as it is built.
      ...((mode === 'development' || !!process.env.WITH_DISPATCH) && {
        DISPATCH_SECRET: bindings.secret(),
      }),
      // What one address may ask for in a minute, and one player, in the cheapest requests there are
      // (src/worker/routes.ts). Two hundred people can join from a station's in the same minute.
      // Workers of one account share what they count under a number, so the test site has its own.
      ADDRESS: bindings.rateLimit({
        namespace: mode === 'dev' ? '7201' : '7101',
        simple: { limit: 14_000, period: 60 },
      }),
      PLAYER: bindings.rateLimit({
        namespace: mode === 'dev' ? '7202' : '7102',
        simple: { limit: 750, period: 60 },
      }),
    },
  },
}));
