import { Check, Shuffle } from 'lucide-react';
import { useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Refusal } from '../../site/ask.ts';
import { shuffled } from '../chance.ts';
import type { Playing } from '../screens.ts';
import { useEnd } from '../shared/useEnd.ts';
import { Band } from './Band.tsx';
import { tileText, tileWidth } from './board.ts';
import { gather } from './gather.ts';
import { GROUPS, MISTAKES } from './rules.ts';
import type { CategoriesBoard } from './server.ts';

type Shown = Playing<CategoriesBoard>['board'];

export function Play({ board, send, finish, contrast }: Playing<CategoriesBoard>) {
  /** The board before the guess, while that is sent and what it found gathers. */
  const [held, setHeld] = useState<Shown>();
  const { tiles, groups, mistakes, result } = held ?? board;
  const [order, setOrder] = useState(() => tiles.map((_, tile) => tile));
  const [selected, setSelected] = useState<number[]>([]);
  const [said, setSaid] = useState<string>();
  /** The tiles of a guess that found nothing. */
  const [missed, setMissed] = useState<number[]>([]);
  /** The groups from here on are found on this page, and come in as they are. */
  const [first, setFirst] = useState(groups.length);
  const grid = useRef<HTMLDivElement>(null);
  useEnd(!!result, grid, finish);

  const left = order.filter((tile) => !groups.some((group) => group.tiles.includes(tile)));
  const picked = selected.filter((tile) => left.includes(tile));
  const over = !!result;

  function change(tiles: number[]) {
    if (over) return;
    setSaid(tiles.length > GROUPS ? 'Four at a time' : undefined);
    setMissed([]);
    if (tiles.length <= GROUPS) setSelected(tiles);
  }
  async function submit() {
    if (held || over) return;
    if (picked.length < GROUPS) return setSaid('Pick four');
    setHeld(board);
    setFirst(groups.length);
    setSaid(undefined);
    setMissed([]);
    let back = () => {};
    try {
      const next = await send('guess', { tiles: picked });
      const isIt = (tiles?: number[] | null) => !!tiles?.every((tile) => picked.includes(tile));
      // Another tab may have guessed something else.
      if (next?.groups.some(({ solved, tiles }) => solved && isIt(tiles)))
        back = await gather(grid.current!, picked);
      else if (isIt(next?.lastGuess)) {
        setSaid(next!.oneAway ? 'One away!' : 'Not a group');
        setMissed(picked);
      }
    } catch (failure) {
      if (failure instanceof Refusal && failure.code === 'already_tried')
        setSaid('Already guessed');
    }
    // The tiles are where they moved to once the group is in its row.
    flushSync(() => setHeld(undefined));
    back();
  }

  return (
    <div className="categories" data-contrast={contrast}>
      <div>
        <p className="said" role="status">
          {said}
        </p>
        <div
          ref={grid}
          className="tiles"
          role="group"
          aria-label="Words"
          aria-busy={!!held}
          inert={over}
        >
          {groups.map((group, i) => (
            <Band
              key={group.level}
              group={group}
              words={group.tiles.map((tile) => tiles[tile]!)}
              contrast={contrast}
              fresh={i < first ? undefined : i - first}
            />
          ))}
          {left.map((tile) => {
            const on = picked.includes(tile);
            return (
              <button
                key={tile}
                type="button"
                className={missed.includes(tile) ? 'missed' : undefined}
                data-tile={tile}
                aria-pressed={on}
                style={{ '--wide': tileWidth(tiles[tile]!) }}
                onClick={() =>
                  change(on ? picked.filter((each) => each !== tile) : [...picked, tile])
                }
              >
                {tileText(tiles[tile]!)}
                {on && contrast && <Check size={16} aria-hidden="true" />}
              </button>
            );
          })}
        </div>
        <p className="left">
          Mistakes left
          <span role="img" aria-label={String(MISTAKES - mistakes)}>
            {Array.from({ length: MISTAKES }, (_, i) => (
              <i key={i} data-used={i >= MISTAKES - mistakes} />
            ))}
          </span>
        </p>
        <div className="actions" inert={over}>
          <button
            type="button"
            className="btn second"
            onClick={() => !held && setOrder(shuffled(order))}
          >
            <Shuffle size={18} />
            Shuffle
          </button>
          <button type="button" className="btn second" onClick={() => change([])}>
            Clear
          </button>
          <button
            type="button"
            className="btn"
            data-ready={picked.length === GROUPS}
            onClick={() => void submit()}
          >
            Submit
          </button>
        </div>
      </div>
    </div>
  );
}
