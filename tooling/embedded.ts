/** Each DSP's dashboard, whose Games page shows the site. */
const DASHBOARDS = 'https://*.dspdispatch.com';

/** The addresses whose pages may hold the site and be told by it, as the rule `frame-ancestors`
 * writes them: those `EMBEDDED_BY` names where the site is built, with spaces between. */
export function embeddedBy(mode: string, named = process.env.EMBEDDED_BY) {
  const all = (named || DASHBOARDS).trim().split(/\s+/);
  // While the site is worked on, any page of this machine.
  return mode === 'development' ? [...all, 'http://localhost:*'] : all;
}
