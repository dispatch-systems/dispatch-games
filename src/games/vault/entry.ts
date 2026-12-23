/** The four digits being entered, a dash for each still to come. */
export const BLANK = '----';

export interface Entry {
  code: string;
  /** The place chosen to change, where one was. */
  picked?: number;
}

/** Where the next digit goes, or -1 once there is no room. */
export const cursor = ({ code, picked }: Entry) => picked ?? code.indexOf('-');

const put = (code: string, at: number, digit: string): Entry => ({
  code: at < 0 ? code : code.slice(0, at) + digit + code.slice(at + 1),
});

/** What is entered after a digit or `Backspace`, which takes back the digit chosen, or the last. */
export function enter(entry: Entry, key: string): Entry {
  const { code, picked } = entry;
  if (/^[0-9]$/.test(key)) return put(code, cursor(entry), key);
  if (key !== 'Backspace') return entry;
  const last = code.search(/[0-9](?=-*$)/);
  return put(code, picked !== undefined && code[picked] !== '-' ? picked : last, '-');
}

/** What keeps the digits from being tried, if anything does. */
export function wrong(code: string, tried: string[]) {
  if (code.includes('-')) return 'Enter four digits';
  if (new Set(code).size < code.length) return 'Use four different digits';
  return tried.includes(code) ? 'Already tried' : undefined;
}
