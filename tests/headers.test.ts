import { expect, test } from 'vitest';
import { headers } from '../tooling/headers.ts';

const PAGE = '<script>let a;</script>';

test('only the dashboards may hold the live site, and it is searchable', () => {
  const live = headers({}, [], PAGE);
  expect(live).toContain('frame-ancestors https://*.dspdispatch.com\n');
  expect(live).not.toContain('noindex');
});

test('only its own dashboard may hold the test site, which search engines leave out', () => {
  const dev = headers({ test: true, embeddedBy: 'https://dashboard.test' }, [], PAGE);
  expect(dev).toContain('frame-ancestors https://dashboard.test\n');
  expect(dev).toContain('X-Robots-Tag: noindex');
});

test('only a file the build made is kept, as any other address gets the page', () => {
  const rules = headers({}, ['assets/index-a1.js'], PAGE);
  expect(rules).toMatch(/^\/\*\n( {2}.+\n)* {2}Cache-Control: .*must-revalidate, no-transform\n/);
  expect(rules).toContain('\n/assets/index-a1.js\n  ! Cache-Control\n  Cache-Control: public, max');
  expect(rules.match(/immutable/g)).toHaveLength(1);
});

test('more rules than Cloudflare reads fail the build', () => {
  const files = Array.from({ length: 100 }, (_, index) => `assets/${index}.js`);
  expect(() => headers({}, files, PAGE)).toThrow();
});

test('no script may be written in the page but its own', () => {
  // As `openssl dgst -sha256 -binary | base64` has it.
  expect(headers({}, [], PAGE)).toContain(
    "script-src 'self' 'sha256-81WALLbUROF1pWdYjuQYKuIcGgY/+TqVJr8UsV6Tkvo=';",
  );
});
