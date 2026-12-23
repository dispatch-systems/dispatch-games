/** Puts the built site on Cloudflare, its database's changes first. `npm run release`, after a
 * build. */
import { execFileSync } from 'node:child_process';
import { database } from './built.ts';

const cf = (...command: string[]) => execFileSync('npx', ['cf', ...command], { stdio: 'inherit' });
cf('d1', 'migrations', 'apply', database);
cf('deploy', '--prebuilt', '--no-provision');
