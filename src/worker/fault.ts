/** A request that isn't answered, by the name the site knows it by. */
export class Fault extends Error {
  readonly code: string;
  readonly status: number;
  /** What else the answer says, such as a username that is free. */
  readonly more: object | undefined;
  constructor(code: string, status: number, more?: object) {
    super(code);
    this.code = code;
    this.status = status;
    this.more = more;
  }
}
