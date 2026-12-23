/** Fails when the first visit loads more than it should. `npm run sizes`, after a build. */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

const SITE = '.cloudflare/output/v1/workers/default/assets';
/** Kilobytes, compressed, of the page with the scripts and styles it names. */
const MOST = 90;

const page = readFileSync(`${SITE}/index.html`, 'utf8');
const names = page.matchAll(/(?:src|href)="(\/[^"]+\.(?:js|css))"/g);
const named = [...new Set([...names].map((match) => match[1]!))];
if (!named.some((path) => path.endsWith('.js'))) throw new Error('The page names no script.');

let total = 0;
for (const path of ['/index.html', ...named]) {
  const size = gzipSync(readFileSync(SITE + path)).length / 1024;
  total += size;
  console.log(`${size.toFixed(1).padStart(6)} KB  ${path}`);
}
console.log(`${total.toFixed(1).padStart(6)} KB  in all, of ${MOST} allowed`);
if (total > MOST) process.exit(1);
