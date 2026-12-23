import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { embeddedBy } from './tooling/embedded.ts';
import { headersFile } from './tooling/headers.ts';
import { pageScripts } from './tooling/scripts.ts';
import { version } from './tooling/version.ts';
import { shortWords } from './tooling/words.ts';

// The mode is the site's, as cloudflare.config.ts reads it.
export default defineConfig(({ mode }) => ({
  environments: {
    client: {
      build: {
        // Vite's own, but for iPhones that stopped short of iOS 16.4: they skip a media query written
        // as `(width <= 720px)`, which the build makes of `(max-width: 720px)` where all can read it.
        target: ['chrome111', 'edge111', 'firefox114', 'safari16', 'ios16'],
        rolldownOptions: {
          output: {
            // What is big and seldom changes gets a file of its own, which the browser keeps when
            // the site changes: the others name each other, so most of them are then new.
            codeSplitting: {
              groups: [
                { name: 'react', test: /\/node_modules\/(react|react-dom|scheduler)\// },
                { name: 'early', test: /\/site\/early\.ts$/ },
                // The rest of the first page in one, as each file more has it shown later.
                { name: 'site', tags: ['$initial'] },
                // A game's words or map.
                { name: (id) => /(\w+)\.(txt|json)/.exec(id)?.[1] ?? null },
              ],
            },
          },
        },
      },
    },
  },
  define: {
    VERSION: JSON.stringify(version()),
    EMBEDDED_BY: JSON.stringify(embeddedBy(mode)),
  },
  plugins: [
    react(),
    cloudflare(),
    shortWords(),
    pageScripts(),
    headersFile({ test: mode === 'dev', embeddedBy: embeddedBy(mode) }),
  ],
}));
