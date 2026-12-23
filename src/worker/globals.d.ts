/// <reference types="vite/types/importMeta.d.ts" />

/** The commit this was built from, which the build writes in. */
declare const VERSION: string;

/** A picture's address. */
declare module '*.svg' {
  const address: string;
  export default address;
}

/** A file's own text, which the build writes in. */
declare module '*?raw' {
  const text: string;
  export default text;
}
