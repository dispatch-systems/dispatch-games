import 'react';

declare module 'react' {
  interface CSSProperties {
    /** A value a style sheet reads. */
    [name: `--${string}`]: string | number | undefined;
  }
}
