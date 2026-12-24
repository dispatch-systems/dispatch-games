import { spawn, type ChildProcess } from 'node:child_process';
import { stripVTControlCharacters } from 'node:util';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { GAMES } from '../../src/games/index.ts';

const PORT = 5199;
const SITE = `http://localhost:${PORT}`;

/** What a phone's browser leaves the page, with its own bars up unless it says. */
const SCREENS = {
  'an iPhone': [390, 664],
  'an iPhone held sideways': [734, 340],
  'a small iPhone held sideways': [568, 320],
  'an iPhone Duo folded': [382, 580],
  'an iPhone Duo folded, held sideways': [594, 368],
  'an iPhone Duo folded, held sideways, with no bars': [594, 406],
  'an iPhone Duo open': [951, 585],
  'an iPhone Duo open, held upright': [669, 867],
  'half of an iPhone Duo open': [385, 571],
  'a Galaxy Fold folded': [344, 740],
} satisfies Record<string, [number, number]>;

const next = (page: Page) =>
  page.locator('.foot .btn, .compared .btn').filter({ hasText: /Next/ }).waitFor();

/** What makes a game's next screen, where it has one that is laid out otherwise, and what the game
 * then says of the move. */
const MOVES: Record<string, (page: Page) => Promise<RegExp | void>> = {
  async wordy(page) {
    await page.keyboard.type('zzzzz');
    await page.keyboard.press('Enter');
    return /^Not a word$/;
  },
  async categories(page) {
    // One of each group's, as the samples name them.
    for (const group of ['A', 'B', 'C', 'D'])
      await page.locator('.tiles button', { hasText: group }).first().click();
    await page.getByRole('button', { name: 'Submit' }).click();
    const said = /^Not a group$/;
    await page.getByText(said).waitFor({ state: 'attached' });
    // The four shake as they turn out not to be one.
    await page.evaluate(() => Promise.all(document.getAnimations().map((each) => each.finished)));
    return said;
  },
  async huey(page) {
    await page.getByRole('button', { name: 'Reveal' }).click();
    await next(page);
  },
  // Each attempt but the last made, with both of its marks.
  async vault(page) {
    const guesses = ['1234', '2345', '3456', '4567', '5678'].map((code) => ({
      code,
      placed: 2,
      misplaced: 2,
    }));
    await page.route('**/api/today', async (route) => {
      const response = await route.fetch();
      const today = JSON.parse(await response.text(), (_, value) =>
        value?.hintLimit ? { ...value, guesses } : value,
      );
      await route.fulfill({ response, json: today });
    });
    await page.reload();
    await page.getByText('1 attempt left').waitFor();
  },
  async slice(page) {
    const shape = (await page.locator('.board').boundingBox())!;
    const middle = shape.y + shape.height / 2;
    await page.mouse.move(shape.x + 1, middle);
    await page.mouse.down();
    await page.mouse.move(shape.x + shape.width - 1, middle, { steps: 5 });
    await page.mouse.up();
    await next(page);
  },
  async pin_city(page) {
    await page.locator('.map').click();
    await page.getByRole('button', { name: 'Lock in' }).click();
    await next(page);
    return /^\d+ miles? off$/;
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
    if ((up = stripVTControlCharacters(String(said)).includes(SITE))) break;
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

/** What of a game, and of what it `said`, is out of sight, for good or until something is scrolled,
 * at each size where any is. */
async function hidden(page: Page, said?: RegExp) {
  const found: Record<string, string[]> = {};
  for (const [name, [width, height]] of Object.entries(SCREENS)) {
    await page.setViewportSize({ width: width!, height: height! });
    const out = await page.evaluate(() => {
      const scrolled = [...document.querySelectorAll('html, .stage, .stage *')]
        .filter(
          (part) =>
            part.matches('html, .stage') || /auto|scroll/.test(getComputedStyle(part).overflow),
        )
        .map((part) => ({
          name: part.className.toString() || 'the page',
          down: part.scrollHeight - part.clientHeight,
          across: part.scrollWidth - part.clientWidth,
        }))
        // A pixel is what sizes are rounded by.
        .filter(({ down, across }) => down > 1 || across > 1)
        .map(({ name, down, across }) => `${name}: ${down} down, ${across} across`);
      const cut = [...document.querySelectorAll('.stage button, .stage canvas')]
        .filter((part) => {
          const { top, right, bottom, left } = part.getBoundingClientRect();
          return top < -1 || left < -1 || bottom > innerHeight + 1 || right > innerWidth + 1;
        })
        .map((part) => `${part.textContent || part.className}: off the screen`);
      return [...scrolled, ...cut];
    });
    if (said) {
      // A pixel is what's there for a screen reader alone.
      const box = await page.getByText(said).boundingBox();
      if (!box || box.width <= 1 || box.y < 0 || box.y + box.height > height!)
        out.push('what it says: out of sight');
    }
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
    const said = await MOVES[id](page);
    expect(await hidden(page, said ?? undefined)).toEqual({});
  },
  60_000,
);
