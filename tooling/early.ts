import type { Plugin } from 'vite';

/** Has the page run `src/site/early.ts` as soon as that is there, not once all of the site is. It
 * comes first and isn't `async`, which Safari would run only after the others. */
export function earlyScript(): Plugin {
  return {
    name: 'early-script',
    transformIndexHtml: {
      order: 'post',
      handler(_, { bundle }) {
        // While the site is developed it runs with the rest.
        if (!bundle) return;
        const file = Object.values(bundle).find(({ name }) => name === 'early');
        if (!file) throw new Error('The early script has no file of its own.');
        const attrs = { type: 'module', crossorigin: true, src: `/${file.fileName}` };
        return [{ tag: 'script', attrs, injectTo: 'head-prepend' as const }];
      },
    },
  };
}
