// What the API answers, which the Worker makes and the site shows.

/** Who is signed in. */
export interface Player {
  id: number;
  username: string;
  first: string;
  last: string;
  role: 'owner' | 'manager' | 'player';
  /** Removed from the DSP, and signed in only to move to another or to go. */
  removed: boolean;
  /** Without one they come by their dashboard alone. */
  hasPassword: boolean;
  /** The address of their dashboard, for a member of a linked DSP. */
  home: string | null;
  dsp: {
    id: number;
    code: string;
    name: string;
    station: string;
    verified: boolean;
    /** On Dispatch, which says what it is called and whose it is. */
    linked: boolean;
    /** The end of its invite link, for its owner and managers. */
    invite: string | null;
  };
}

/** Where a player's score of a day stands, at their station and among all DSPs. */
export interface Places {
  station: number;
  all: number;
}

/** How a finished day went. */
export interface Result {
  points: number;
  /** `points` out of 100, as Overall counts them. */
  share: number;
  /** Their place that day in their own DSP, unless their scores were removed since. */
  rank: number | null;
  /** The same among other DSPs' players, for a verified one's. */
  places: Places | null;
}

/** A player's record in a game, over every day they have played. */
export interface Standing {
  played: number;
  streak: number;
  bestStreak: number;
  points: number;
  /** What else the game counts. */
  totals: Record<string, number>;
}

/** A player's day of one game. The game itself adds what it shows of it. */
export interface Board {
  day: string;
  number: number;
  /** When the day ends, in Unix milliseconds. */
  resetsAt: number;
  /** How many turns were made, which a move names. */
  turn: number;
  /** In percent: 0 before their first turn, and 100 once their day is over. */
  progress: number;
  result: Result | null;
  record: Standing;
}

/** A round of a game that is played at any time, as it is given to a player. */
export interface Round {
  /** What its chances come from, which names it. */
  seed: number;
}
/** How a finished round went, with the next to play. */
export interface Finished extends Round, Pick<Result, 'points' | 'rank' | 'places'> {
  /** The most they ever scored. Their places are those of the most they did today. */
  best: number;
}

/** Someone on a leaderboard. */
export interface Row {
  /** Those level on points share it. */
  rank: number;
  name: string;
  /** What goes under it: a username, or a DSP's short code or name. */
  sub: string;
  points: number;
  me: boolean;
}

/** A leaderboard, as someone sees it. */
export interface Leaderboard {
  rows: Row[];
  /** Their own row, or their DSP's, when it isn't among those. It has no place without a score,
   * and then `scored` is how many of the five their DSP needs have one. */
  mine: (Pick<Row, 'name' | 'sub' | 'me'> & Partial<Row> & { scored?: number }) | null;
}

/** A signed-in player's day: every daily game, and how their DSP's is going. */
export interface Today {
  me: Player;
  games: Record<string, Board>;
  /** The games that are played at any time, each with the player's best, 0 before there is one. */
  bests: Record<string, number>;
  team: Row[];
}

/** What a move changed. `team` comes once it finished the game. */
export interface Moved {
  board: Board;
  team?: Row[];
}

/** A DSP, as anyone who has its short code sees it. */
export type Dsp = Pick<Player['dsp'], 'code' | 'name' | 'station'>;

/** Someone who comes from a dashboard for the first time. */
export interface Arrival {
  /** What lets them pick a username, once. */
  pass: string;
  dsp: Dsp;
  /** One that is free. */
  username: string;
  /** Whether an account at the DSP may be theirs. */
  connects: boolean;
}
/** What a ticket gives whoever is at a dashboard: their day, or what they are asked first. */
export type Entered = Partial<Today> & { arrival?: Arrival; admin?: true };

/** Someone at a DSP, as its owner and managers see them. */
export interface Mate {
  id: number;
  username: string;
  first: string;
  last: string;
  role: Player['role'];
  joined: number;
}
/** What a DSP's owner and managers look after. */
export interface Players {
  players: Mate[];
  /** The end of its invite link. */
  invite: string;
  /** What a verified DSP asks to be called, until that is answered. */
  wanted: Dsp | null;
}

/** A DSP, as the platform owner sees it. */
export interface AdminDsp extends Dsp {
  id: number;
  verified: boolean;
  linked: boolean;
  /** Up to be verified: it has the players, and nobody has declined it. */
  waiting: boolean;
  wanted: Dsp | null;
  /** Its owner's address, where they gave one. */
  email: string | null;
  players: number;
}
/** A DSP on Dispatch whose short code another one here has. */
export interface Unlinked extends Dsp {
  /** Dispatch's own. */
  id: string;
  /** Whether it is linked, and only the short code is still to be its own. */
  linked: boolean;
}
/** Something for the platform owner to look at. Without a `username` it is about the DSP. */
export interface Report {
  id: number;
  kind: 'username' | 'scores' | 'dsp';
  dsp: { id: number; code: string; name: string };
  player: number | null;
  username: string | null;
  /** The game, or the address of who says the DSP is theirs. */
  detail: string;
  /** For `scores` in a daily game, how many days in a row were perfect. */
  days: number | null;
  /** For `scores` in any other, what the round scored and how long it took. */
  points: number | null;
  seconds: number | null;
}
/** Everything the platform owner looks after. */
export interface Overview {
  dsps: AdminDsp[];
  unlinked: Unlinked[];
  games: { game: string; shown: boolean; played: number; left: number | null }[];
  reports: Report[];
}
