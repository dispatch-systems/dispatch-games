import { expect, test } from 'vitest';
import { headers } from '../tooling/headers.ts';

test('only the dashboards may hold the live site, and it is searchable', () => {
  const live = headers({});
  expect(live).toContain('frame-ancestors https://*.dspdispatch.com\n');
  expect(live).not.toContain('noindex');
});

test('only its own dashboard may hold the test site, which search engines leave out', () => {
  const dev = headers({ test: true, embeddedBy: 'https://dashboard.test' });
  expect(dev).toContain('frame-ancestors https://dashboard.test\n');
  expect(dev).toContain('X-Robots-Tag: noindex');
});
