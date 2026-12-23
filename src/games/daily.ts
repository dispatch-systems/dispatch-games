/** A list a daily game is made from, such as Wordy's words. */
export interface Item {
  /** What names it in its list. */
  item: string;
  data: string;
  /** How many days have had it. */
  uses: number;
}

/** What a day is drawn from: its game's list. */
export interface Source {
  /** Items used less than the rest, `count` of them, by chance. */
  least(count: number): Promise<Item[]>;
  every(): Promise<Item[]>;
}

/** What only the server does for a daily game. `Day` is what everyone gets on a day, and `Play`
 * what one player has done with it. Both are kept as JSON. */
export interface Daily<Day, Play> {
  /** The most a day scores, which the overall score counts as 100. */
  most: number;
  /** Whether someone good at it often scores the most. In any other, days of it in a row are put
   * on the platform owner's list. */
  often?: true;
  /** Whether each item of its list is one day's alone, so the list runs out. */
  once?: true;
  /** Makes a day, and names the items it used up. */
  draw(from: Source): Promise<{ day: Day; items?: string[] }>;
  /** A day not begun. */
  start: Play;
  /** What a player may send, by its address: each gives the play after it, or throws `Refused`. */
  moves: Record<string, (play: Play, sent: Sent, day: Day) => Play>;
  /** The moves that aren't turns, so a day that is over still takes them. */
  late?: readonly string[];
  /** How many turns were made. A move names it, so one from a board that is behind is refused. */
  turn(play: Play): number;
  /** What the day scores, once it is over. */
  points(play: Play, day: Day): number | null;
  /** How much of a day begun is played, from 0 to 1. */
  progress(play: Play): number;
  /** What the player may see of it. */
  view(play: Play, day: Day): object;
  /** A player's own totals after a day that scored `points`, for a game that keeps more than the
   * days played, the points and the streak. */
  tally?(totals: Record<string, number>, play: Play, points: number): Record<string, number>;
}

/** What a player sent, not yet checked. */
export type Sent = Readonly<Record<string, unknown>>;
