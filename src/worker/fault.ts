/** A request that isn't answered, by the name the site knows it by. */
export class Fault extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number) {
    super(code);
    this.code = code;
    this.status = status;
  }
}
