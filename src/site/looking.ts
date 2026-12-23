/** A leaderboard, as it is asked for. */
export interface Looking {
  who: 'dsp' | 'station' | 'all' | 'teams';
  game: string;
  period: 'today' | 'month' | 'all';
}
let last: Looking = { who: 'dsp', game: 'overall', period: 'today' };

/** The board last looked at, for whoever comes back to it. */
export const lastLooked = () => last;
export const look = (at: Looking) => (last = at);
/** Has a game's own board shown next. */
export const lookAt = (game: string) => (last = { ...last, game, period: 'today' });
