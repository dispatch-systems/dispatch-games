import type { Sent } from './daily.ts';

/** What a round came to. */
export interface Scored {
  points: number;
  /** For how many milliseconds it was played. */
  lasted: number;
  /** Whether only a machine would score so, which goes on the platform owner's list. */
  machine: boolean;
}

/** What only the server does for a game played at any time: says what a round came to, or throws
 * `Refused` where it couldn't have. A game that can be played again from its moves is sent them,
 * and one that can't its score, which it checks against the most there can be in that time. */
export type Anytime = (seed: number, sent: Sent) => Scored;
