import { spawn, type ChildProcess } from 'node:child_process';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { GAMES } from '../../src/games/index.ts';

const PORT = 5199;
const SITE = `http://localhost:${PORT}`;

/** What a phone's browser leaves the page, with its own bars up. */
const SCREENS = {
  'an iPhone': [390, 664],
  'an iPhone held sideways': [734, 340],
  'a small iPhone held sideways': [568, 320],
  'an iPhone Duo folded': [382, 580],
  'an iPhone Duo folded, held sideways': [594, 368],
  'an iPhone Duo open': [951, 585],
  'an iPhone Duo open, held upright': [669, 867],
  'half of an iPhone Duo open': [385, 571],
  'a Galaxy Fold folded': [344, 740],
} satisfies Record<string, [number, number]>;

/** What makes a game's next screen, where it has one that is laid out otherwise. */
const MOVES: Record<string, (page: Page) => Promise<void>> = {
  huey: (page) => page.getByRole('button', { name: 'Reveal' }).click(),
  async slice(page) {
    const shape = (await page.locator('.board').boundingBox())!;
    const middle = shape.y + shape.height / 2;
    await page.mouse.move(shape.x + 1, middle);
    await page.mouse.down();
    await page.mouse.move(shape.x + shape.width - 1, middle, { steps: 5 });
    await page.mouse.up();
  },
  async pin_city(page) {
    await page.locator('.map').click();
    await page.getByRole('button', { name: 'Lock in' }).click();
  },
};

let server: ChildProcess;
let browser: Browser;
let player: BrowserContext;

beforeAll(async () => {
  server = spawn('npm', ['run', 'dev', '--', '--port', String(PORT), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'inherit'],
    detached: true,
  });
  let up = false;
  // It ends with the server, which says why itself.
  for await (const said of server.stdout!.iterator({ destroyOnReturn: false }))
    if ((up = String(said).includes(SITE))) break;
  if (!up) throw new Error('The site didn’t start.');
  server.stdout!.resume();
  browser = await chromium.launch();
  player = await browser.newContext({ hasTouch: true });
  // How to play would lie over each game.
  await player.addInitScript(
    (games) => games.forEach((id) => localStorage.setItem(`guided ${id}`, 'true')),
    GAMES.map(({ id }) => id),
  );
  // Someone new, who has every game still to play.
  const joined = await player.request.post(`${SITE}/api/join`, {
    headers: { origin: SITE },
    data: { invite: 'nllg23', username: `fits_${Date.now().toString(36)}`, password: 'drivers24' },
  });
  expect(joined.status()).toBe(200);
}, 60_000);

afterAll(async () => {
  await browser?.close();
  // With all it started.
  if (server.exitCode === null) process.kill(-server.pid!);
});

/** What of a game is out of sight until something is scrolled, at each size where any is. */
async function hidden(page: Page) {
  const found: Record<string, string[]> = {};
  for (const [name, [width, height]] of Object.entries(SCREENS)) {
    await page.setViewportSize({ width: width!, height: height! });
    const out = await page.evaluate(() =>
      [...document.querySelectorAll('html, .stage *')]
        .filter(
          (part) => part.matches('html') || /auto|scroll/.test(getComputedStyle(part).overflow),
        )
        .map((part) => ({
          name: part.className.toString() || 'the page',
          down: part.scrollHeight - part.clientHeight,
          across: part.scrollWidth - part.clientWidth,
        }))
        // A pixel is what sizes are rounded by.
        .filter(({ down, across }) => down > 1 || across > 1)
        .map(({ name, down, across }) => `${name}: ${down} down, ${across} across`),
    );
    if (out.length) found[name] = out;
  }
  return found;
}

test.concurrent.each(GAMES.map(({ id }) => id))(
  '%s is played without scrolling',
  async (id) => {
    const page = await player.newPage();
    await page.goto(`${SITE}/${id.replaceAll('_', '-')}`);
    await page.locator('.stage > *').waitFor();
    expect(await hidden(page)).toEqual({});
    if (!MOVES[id]) return;
    await MOVES[id](page);
    await page.locator('.foot .btn, .compared .btn').filter({ hasText: /Next/ }).waitFor();
    expect(await hidden(page)).toEqual({});
  },
  60_000,
);
