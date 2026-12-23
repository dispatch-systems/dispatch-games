import type { Daily, Item, Sent } from '../../src/games/daily.ts';

/** One player's day of a daily game, by its own rules alone. */
export class Played<Day, Play> {
  play: Play;
  readonly game: Daily<Day, Play>;
  readonly day: Day;
  constructor(game: Daily<Day, Play>, day: Day) {
    this.game = game;
    this.day = day;
    this.play = game.start;
  }
  /** Makes a move, and gives what the player then sees. */
  send(move: string, sent: Sent = {}) {
    this.play = this.game.moves[move]!(this.play, sent, this.day);
    return this.view();
  }
  view = () => this.game.view(this.play, this.day);
  points = () => this.game.points(this.play, this.day);
  progress = () => this.game.progress(this.play);
}

/** Draws days from a list as the server does, counting what each used. */
export function drawing<Day>(game: Pick<Daily<Day, never>, 'draw'>, list: Omit<Item, 'uses'>[]) {
  const uses = new Map(list.map(({ item }) => [item, 0]));
  const every = () => list.map((each) => ({ ...each, uses: uses.get(each.item)! }));
  return async () => {
    const { day, items = [] } = await game.draw({
      least: (count) =>
        Promise.resolve(
          every()
            .map((each) => ({ ...each, roll: Math.random() }))
            .sort((a, b) => a.uses - b.uses || a.roll - b.roll)
            .slice(0, count),
        ),
      every: () => Promise.resolve(every()),
    });
    for (const item of items) uses.set(item, uses.get(item)! + 1);
    return { day, uses };
  };
}
