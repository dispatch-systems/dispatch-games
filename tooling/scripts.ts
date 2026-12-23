import type { Plugin } from 'vite';

/** Has the page load the scripts its first one needs as scripts too, not ahead as `modulepreload`s:
 * Safari keeps one of those that didn't come, and has it still when the page is loaded again. Of
 * them `src/site/early.ts` is the first, so it runs while the rest are on their way. They and the
 * style are marked as `needed`: without one the page loads itself again. The comments in it stay
 * here. */
export function pageScripts(): Plugin {
  return {
    name: 'page-scripts',
    config: () => ({
      build: {
        modulePreload: {
          polyfill: false,
          resolveDependencies: (_, scripts, { hostType }) => (hostType === 'html' ? scripts : []),
        },
      },
    }),
    transformIndexHtml: {
      order: 'post',
      handler(page, { bundle }) {
        // While the site is developed there are none.
        if (!bundle) return;
        const ahead = /\s*<link rel="modulepreload" crossorigin href="(.+?)">/g;
        const files = Array.from(page.matchAll(ahead), (match) => match[1]!);
        const early = files.findIndex((file) => file.startsWith('/assets/early-'));
        if (early === -1) throw new Error('The early script has no file of its own.');
        files.unshift(...files.splice(early, 1));
        const scripts = files.map(
          (file) => `<script type="module" crossorigin src="${file}"></script>\n    `,
        );
        return page
          .replaceAll(/^\s*(?:\/\/ .*|<!-- .* -->)\n/gm, '')
          .replace(ahead, '')
          .replace('<script type="module"', `${scripts.join('')}$&`)
          .replaceAll(/<(?:script type="module"|link rel="stylesheet")/g, '$& data-needed');
      },
    },
  };
}
