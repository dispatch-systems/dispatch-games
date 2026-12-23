import { keep } from './kept.ts';

/** Whether another page holds the site: that is a DSP's dashboard, as no other may. */
export const isFramed = globalThis.self !== globalThis.top;

/** Who is at the dashboard, as Dispatch names them. Nobody, for the platform owner. */
export type Who = { dsp: string; member: string } | null;
/** What the dashboard says when asked. It may have no ticket to give. */
interface Said {
  who: Who;
  ticket: string | null;
}
/** How long it has to answer. A ticket is its server's to make. */
const WAIT = { who: 5000, ticket: 10_000 };

const waiting: { [Each in keyof Said]?: (said: Said[Each]) => void } = {};
/** The address of the dashboard, once it has said something. */
let dashboard: string | undefined;

/** Whether a page's address is on the list of those that may hold the site. */
export const isDashboard = (address: string) =>
  EMBEDDED_BY.some((rule) =>
    new RegExp(`^${rule.replaceAll('.', '\\.').replaceAll('*', '[\\w.-]+')}$`).test(address),
  );

const say = (what: object, to: string) => parent.postMessage({ dispatchGames: 1, ...what }, to);

function asked<What extends keyof Said>(what: What) {
  return new Promise<Said[What]>((resolve, reject) => {
    (waiting[what] as typeof resolve | undefined) = resolve;
    setTimeout(() => reject(new Error('The dashboard didn’t answer.')), WAIT[what]);
  });
}
/** Asks who is there. It says nothing of its own, so any page may hear it. */
export function askWho() {
  say({ ready: true }, '*');
  return asked('who');
}
export function askTicket() {
  say({ ticket: true }, dashboard!);
  return asked('ticket');
}

/** Tells the dashboard which page is up, and whether that is a game. */
export function tellAt(playing: boolean) {
  if (dashboard) say({ at: location.pathname, playing }, dashboard);
}

/** Tells the dashboard of a step to another page, or `back` to one, before that is up. The
 * browser's history is the dashboard's to keep, as steps in a frame's own lead nowhere once the
 * dashboard has loaded again. */
export function tellStep(to: string, back = false) {
  if (dashboard) say({ to, back }, dashboard);
}
/** Shows the page the browser's Back or Forward led the dashboard to. */
let show: (to: string) => void = () => undefined;
export const whenSent = (then: typeof show) => {
  show = then;
};

if (isFramed)
  addEventListener('message', ({ source, origin, data }: MessageEvent) => {
    const said = data as
      (Partial<Said> & { dispatchGames?: 1; theme?: string; go?: string }) | null;
    if (source !== parent || said?.dispatchGames !== 1 || !isDashboard(origin)) return;
    dashboard = origin;
    if (said.theme === 'light' || said.theme === 'dark') {
      // `index.html` has it so from the start the next time.
      document.documentElement.className = `framed on-${said.theme}`;
      keep('theme', said.theme);
    }
    if (said.who !== undefined) waiting.who?.(said.who);
    if (said.ticket !== undefined) waiting.ticket?.(said.ticket);
    if (said.go !== undefined) show(said.go);
  });
