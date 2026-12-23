import { cloudflare } from '@cloudflare/vite-plugin';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { headersFile } from './tooling/headers.ts';
import { version } from './tooling/version.ts';

// The mode is the site's, as cloudflare.config.ts reads it.
export default defineConfig(({ mode }) => ({
  define: { VERSION: JSON.stringify(version()) },
  plugins: [
    react(),
    cloudflare(),
    headersFile({ test: mode === 'dev', embeddedBy: process.env.EMBEDDED_BY }),
  ],
}));
