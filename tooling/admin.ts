/** Prints a link that opens the built site's admin page, once, within ten minutes:
 * `npm run admin -- https://its.address`. */
import { execFileSync } from 'node:child_process';
import { digest, token } from '../src/worker/tokens.ts';
import { database } from './built.ts';

const [address] = process.argv.slice(2);
if (!address) throw new Error('Name the address the site is at.');
const opening = token();
const until = Date.now() + 10 * 60_000;
const sql = `INSERT INTO admins VALUES ('${await digest(opening)}', 'opening', ${until})`;
execFileSync('npx', ['cf', 'd1', 'query', database, '--sql', sql]);
// After the #, so no server is ever sent it.
console.log(new URL(`/admin#${opening}`, address).href);
