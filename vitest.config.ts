import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';
import { shortWords } from './tooling/words.ts';

export default defineConfig({
  test: {
    projects: [
      {
        define: { EMBEDDED_BY: JSON.stringify(['https://*.dashboard.test']) },
        plugins: [shortWords()],
        test: { name: 'node', include: ['tests/{,games/,site/}*.test.ts'] },
      },
      {
        // The site as `npm run dev` serves it, in a browser.
        test: { name: 'screens', include: ['tests/screens/*.test.ts'], hookTimeout: 60_000 },
      },
      {
        // The Worker's, run in Cloudflare's own runtime with a database of its own.
        define: { VERSION: JSON.stringify('test') },
        plugins: [
          shortWords(),
          cloudflareTest(async () => ({
            config: true,
            miniflare: { bindings: { MIGRATIONS: await readD1Migrations('migrations') } },
          })),
        ],
        test: {
          name: 'worker',
          include: ['tests/worker/**/*.test.ts'],
          setupFiles: ['tests/worker/setup.ts'],
          // Passwords are slow on purpose, and slower on a machine with much else to do.
          testTimeout: 30_000,
          // It is written for Node's `require`, which the runtime here has no way to follow.
          deps: { optimizer: { ssr: { enabled: true, include: ['obscenity'] } } },
        },
      },
    ],
  },
});
