import { expect, test } from 'vitest';
import { embeddedBy } from '../tooling/embedded.ts';
import { headers } from '../tooling/headers.ts';

const PAGE = '<script>let a;</script>';
const LIVE = { embeddedBy: embeddedBy('production', undefined) };

test('only the dashboards may hold the live site, and it is searchable', () => {
  const live = headers(LIVE, [], PAGE);
  expect(live).toContain('frame-ancestors https://*.dspdispatch.com\n');
  expect(live).not.toContain('noindex');
});

test('only its own dashboard may hold the test site, which search engines leave out', () => {
  const named = 'https://dashboard.test  https://*.dashboard.test';
  const dev = headers({ test: true, embeddedBy: embeddedBy('dev', named) }, [], PAGE);
  expect(dev).toContain('frame-ancestors https://dashboard.test https://*.dashboard.test\n');
  expect(dev).toContain('X-Robots-Tag: noindex');
});

test('a page of this machine may hold the site only while it is worked on', () => {
  for (const mode of ['production', 'dev', 'test'])
    expect(embeddedBy(mode, '')).toEqual(['https://*.dspdispatch.com']);
  expect(embeddedBy('development', '')).toContain('http://localhost:*');
});

test('only a file the build made is kept, as any other address gets the page', () => {
  const rules = headers(LIVE, ['assets/index-a1.js'], PAGE);
  expect(rules).toMatch(/^\/\*\n( {2}.+\n)* {2}Cache-Control: .*must-revalidate, no-transform\n/);
  expect(rules).toContain('\n/assets/index-a1.js\n  ! Cache-Control\n  Cache-Control: public, max');
  expect(rules.match(/immutable/g)).toHaveLength(1);
});

test('more rules than Cloudflare reads fail the build', () => {
  const files = Array.from({ length: 100 }, (_, index) => `assets/${index}.js`);
  expect(() => headers(LIVE, files, PAGE)).toThrow();
});

test('no script may be written in the page but its own', () => {
  // As `openssl dgst -sha256 -binary | base64` has it.
  expect(headers(LIVE, [], PAGE)).toContain(
    "script-src 'self' 'sha256-81WALLbUROF1pWdYjuQYKuIcGgY/+TqVJr8UsV6Tkvo=';",
  );
});
