import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { headersFile } from './tooling/headers.ts';
import { version } from './tooling/version.ts';
import { shortWords } from './tooling/words.ts';

// The mode is the site's, as cloudflare.config.ts reads it.
export default defineConfig(({ mode }) => ({
  environments: {
    client: {
      build: {
        rolldownOptions: {
          output: {
            // What is big and seldom changes gets a file of its own, which the browser keeps when
            // the site changes: the others name each other, so most of them are then new.
            codeSplitting: {
              groups: [
                { name: 'react', test: /\/node_modules\/(react|react-dom|scheduler)\// },
                // A game's words or map.
                { name: (id) => /(\w+)\.(txt|json)/.exec(id)?.[1] ?? null },
              ],
            },
          },
        },
      },
    },
  },
  define: { VERSION: JSON.stringify(version()) },
  plugins: [
    react(),
    cloudflare(),
    shortWords(),
    headersFile({ test: mode === 'dev', embeddedBy: process.env.EMBEDDED_BY }),
  ],
}));
