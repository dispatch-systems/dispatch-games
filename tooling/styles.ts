/** Fails where the built styles lose something the written ones say. `npm run styles`, after a
 * build. */
import { readdirSync, readFileSync } from 'node:fs';

const FILES = '.cloudflare/output/v1/workers/default/assets/assets';

const css = readdirSync(FILES)
  .filter((name) => name.endsWith('.css'))
  .map((name) => readFileSync(`${FILES}/${name}`, 'utf8'));
const rules = [...css.join('').matchAll(/([^{}]+)\{([^{}]+)\}/g)].map((match) => ({
  selectors: match[1]!.split(','),
  body: match[2]!,
}));
const faults: string[] = [];

// The build can put a part of `font` or the like before the whole, which resets it.
for (const { selectors, body } of rules) {
  const [, part, whole] = /(?:^|;)((font|animation|transition)-[\w-]+):.*;\2:/.exec(body) ?? [];
  if (part) faults.push(`${selectors.join()} has its ${part} reset by the ${whole} after it.`);
}

/** The custom properties a selector sets from others, which `light-dark()` is built as. */
const colorsOf = (selector: string) =>
  rules
    .filter(({ selectors }) => selectors.includes(selector))
    .flatMap(({ body }) => [...body.matchAll(/(?:^|;)(--[\w-]+):[^;]*var\(/g)])
    .map((match) => match[1]!);

// Each is picked where it is written, so what is dark or light by itself has to write them again.
const colors = colorsOf(':root');
if (!colors.length) throw new Error('The page has no colors.');
for (const { selectors } of rules.filter(({ body }) => /(?:^|;)color-scheme:/.test(body)))
  for (const selector of selectors) {
    const own = colorsOf(selector);
    const missing = colors.filter((color) => !own.includes(color));
    if (missing.length) faults.push(`${selector} has the page's own ${missing.join(', ')}.`);
  }

for (const fault of faults) console.log(fault);
if (faults.length) process.exit(1);
