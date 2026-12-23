import type { Plugin } from 'vite';

/** How a site is built: which one it is, and who may show it in a frame. */
export interface Site {
  /** The test site, not the live one. */
  test?: boolean;
  /** The addresses whose pages may hold the site, as a rule names them. */
  embeddedBy?: string;
}

/** Each DSP's dashboard, whose Games page shows the site. */
const DASHBOARDS = 'https://*.dspdispatch.com';

/** The rules every file is served with, as Cloudflare reads them from `_headers`. The API's
 * answers are the Worker's own. */
export function headers({ test, embeddedBy = DASHBOARDS }: Site) {
  const policy = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'self'",
    `frame-ancestors ${embeddedBy}`,
  ].join('; ');
  return [
    '/*',
    `  Content-Security-Policy: ${policy}`,
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '  Strict-Transport-Security: max-age=31536000',
    '  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()',
    // The test site is not for search engines.
    ...(test ? ['  X-Robots-Tag: noindex'] : []),
    // Named by what is in them, so they never change.
    '/assets/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
  ].join('\n');
}

/** Writes `_headers` beside the files the browser loads. */
export function headersFile(site: Site): Plugin {
  return {
    name: 'headers-file',
    applyToEnvironment: (environment) => environment.name === 'client',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: '_headers', source: headers(site) });
    },
  };
}
