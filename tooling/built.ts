/** What the last build says of the site it is for, which its mode picked. */
import { readFileSync } from 'node:fs';

const built = readFileSync('.cloudflare/output/v1/workers/default/worker.config.json', 'utf8');
const { name, env } = JSON.parse(built) as { name: string; env: { DB: { id?: string } } };
if (!env.DB.id) throw new Error(`${name} has no database yet.`);

export const database = env.DB.id;
