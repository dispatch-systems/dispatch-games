/** The commit this was built from, which the build writes in. */
declare const VERSION: string;

/** A file's own text, which the build writes in. */
declare module '*?raw' {
  const text: string;
  export default text;
}
