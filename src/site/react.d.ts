import 'react';

declare global {
  /** The addresses whose pages may hold the site, which the build writes in. */
  const EMBEDDED_BY: readonly string[];
}

declare module 'react' {
  interface CSSProperties {
    /** A value a style sheet reads. */
    [name: `--${string}`]: string | number | undefined;
  }
}
