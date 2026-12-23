import { cloudflareTest, readD1Migrations } from '@cloudflare/vitest-plugin';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    projects: [
      { test: { name: 'node', include: ['tests/*.test.ts', 'tests/games/*.test.ts'] } },
      {
        // The Worker's, run in Cloudflare's own runtime with a database of its own.
        define: { VERSION: JSON.stringify('test') },
        plugins: [
          cloudflareTest(async () => ({
            config: true,
            miniflare: { bindings: { MIGRATIONS: await readD1Migrations('migrations') } },
          })),
        ],
        test: {
          name: 'worker',
          include: ['tests/worker/**/*.test.ts'],
          setupFiles: ['tests/worker/setup.ts'],
          // It is written for Node's `require`, which the runtime here has no way to follow.
          deps: { optimizer: { ssr: { enabled: true, include: ['obscenity'] } } },
        },
      },
    ],
  },
});
