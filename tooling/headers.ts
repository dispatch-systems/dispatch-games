import { createHash } from 'node:crypto';
import type { Plugin, Rolldown } from 'vite';

/** How a site is built: which one it is, and who may show it in a frame. */
export interface Site {
  /** The test site, not the live one. */
  test?: boolean;
  /** The addresses whose pages may hold the site, as a rule names them. */
  embeddedBy?: string;
}

/** Each DSP's dashboard, whose Games page shows the site. */
const DASHBOARDS = 'https://*.dspdispatch.com';

/** The most rules Cloudflare reads. It skips the rest. */
const MOST = 100;

/** The rules every file is served with, as Cloudflare reads them from `_headers`: `named` are the
 * files with a name made from what is in them, and `page` is the page, which has a script written in
 * it. The API's answers are the Worker's own. */
export function headers({ test, embeddedBy = DASHBOARDS }: Site, named: string[], page: string) {
  const written = /<script>(.+?)<\/script>/s.exec(page)![1]!;
  const policy = [
    "default-src 'none'",
    `script-src 'self' 'sha256-${createHash('sha256').update(written).digest('base64')}'`,
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    `frame-ancestors ${embeddedBy}`,
  ].join('; ');
  if (named.length >= MOST) throw new Error(`Cloudflare reads ${MOST} rules, and there are more.`);
  return [
    '/*',
    `  Content-Security-Policy: ${policy}`,
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Strict-Transport-Security: max-age=31536000',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    // The test site is not for search engines.
    ...(test ? ['  X-Robots-Tag: noindex'] : []),
    // The page, asked about each time. Cloudflare would add a script to it, which the policy
    // refuses, and take away the ETag that saves sending it again.
    '  Cache-Control: public, max-age=0, must-revalidate, no-transform',
    // These never change. Each is named, as an address without a file gets the page, and a script
    // asked for while a release spreads would be the page for a year.
    ...named.flatMap((file) => [
      `/${file}`,
      '  ! Cache-Control',
      '  Cache-Control: public, max-age=31536000, immutable',
    ]),
    '',
  ].join('\n');
}

/** Writes `_headers` beside the files the browser loads. */
export function headersFile(site: Site): Plugin {
  return {
    name: 'headers-file',
    applyToEnvironment: (environment) => environment.name === 'client',
    generateBundle: {
      order: 'post',
      handler(_, bundle) {
        const named = Object.keys(bundle).filter((file) => file.startsWith('assets/'));
        const page = bundle['index.html'] as Rolldown.OutputAsset;
        const source = headers(site, named, String(page.source));
        this.emitFile({ type: 'asset', fileName: '_headers', source });
      },
    },
  };
}
