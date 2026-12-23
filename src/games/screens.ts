import type { ComponentType } from 'react';
import type { Board, Round, Standing } from '../api.ts';

/** What a game's screens are given. `Shown` is what its server says of the day. */
export interface Given<Shown> {
  board: Board & Shown;
  /** Makes a move, and answers the board after it. Where that couldn't be asked it answers
   * nothing, and the site says so. A move the rules refuse throws a `Refusal`. */
  send: (move: string, said?: object) => Promise<(Board & Shown) | undefined>;
  contrast: boolean;
}
export interface Playing<Shown> extends Given<Shown> {
  /** Goes on to what the day came to, once the last move has been seen. */
  finish: () => void;
  /** Whether something else is open over the game, and has the keyboard. */
  covered: boolean;
}

/** A day as it is shared, which gives nothing of it away. */
export interface Shared {
  text: string;
  /** Draws it on a card of 1800 by 1200. */
  draw?: (canvas: HTMLCanvasElement) => void;
}

/** What the site shows of a game, which its `screens.tsx` exports as `screens`. */
export interface Screens<Shown> {
  /** The day while it is played. It has a page's width and what height is left. */
  Play: ComponentType<Playing<Shown>>;
  /** The day once it is over, on the game's own color, beside its score. */
  Review: ComponentType<Given<Shown>>;
  HowToPlay: ComponentType<{ contrast: boolean }>;
  share: (board: Board & Shown, contrast: boolean) => Shared;
  /** What it counts beyond what every game does. */
  statistics?: (record: Standing) => [label: string, value: string | number][];
  /** Whether it can be drawn in colors anyone can tell apart. */
  contrasts?: true;
}

/** A round as it was played, with what the game's server is `sent` of it. */
export interface Played<Said> extends Round {
  sent: Said;
  points: number;
}

/** What the site shows of a game that is played at any time, exported as `screens` too. */
export interface AnytimeScreens<Said extends object> {
  /** A round while it is played, in the room that a daily game has. */
  Play: ComponentType<{
    /** What the round is made from, once that is here. Another may come in its place, for a round
     * nobody has begun. */
    seed?: number;
    best: number;
    /** Whether something else is open over the game, which then stands still. */
    covered: boolean;
    /** Says that the round is over, in the moment it is. */
    end: (round: Played<Said>) => void;
    /** Goes on to what it came to, once the last of it has been seen. */
    finish: () => void;
  }>;
  /** The round once it is over, beside its score. It fills the place it is given. */
  Review: ComponentType<{ round: Played<Said> }>;
  HowToPlay: ComponentType;
  share: (round: Played<Said>, best: number) => Shared;
}
