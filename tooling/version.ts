import { execFileSync } from 'node:child_process';

/** The commit being built: Cloudflare's builds name it, and elsewhere Git does. */
export const version = () =>
  process.env.WORKERS_CI_COMMIT_SHA ??
  execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
