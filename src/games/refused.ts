/** A move the rules don't allow, by the name the screens know it by. It costs nothing. */
export class Refused extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
