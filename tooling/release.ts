/** Puts the built site on Cloudflare, its database's changes first. `npm run release`, after a
 * build. Which site it is was settled by the build's mode. */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const built = readFileSync('.cloudflare/output/v1/workers/default/worker.config.json', 'utf8');
const { name, env } = JSON.parse(built) as { name: string; env: { DB: { id?: string } } };
if (!env.DB.id) throw new Error(`${name} has no database yet.`);

const cf = (...command: string[]) => execFileSync('npx', ['cf', ...command], { stdio: 'inherit' });
cf('d1', 'migrations', 'apply', env.DB.id);
cf('deploy', '--prebuilt', '--no-provision');
