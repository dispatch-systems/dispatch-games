import { useState, type KeyboardEvent, type PointerEvent } from 'react';
import { flushSync } from 'react-dom';
import type { Playing } from '../screens.ts';
import { Beside, Scored } from '../shared/Beside.tsx';
import { Progress } from '../shared/Progress.tsx';
import { sum } from '../shared/scores.ts';
import { useRounds } from '../shared/useRounds.ts';
import { Lens, lensAt } from './Lens.tsx';
import { away, Map, Pin, WHOLE } from './Map.tsx';
import type { Spot } from './place.ts';
import type { PinCityBoard } from './server.ts';

const [LEFT, TOP, ACROSS, DOWN] = WHOLE;
/** A spot, or the nearest on the map's edge when it is beyond it. */
const within = (x: number, y: number): Spot => [
  Math.round(Math.min(LEFT + ACROSS, Math.max(LEFT, x))),
  Math.round(Math.min(TOP + DOWN, Math.max(TOP, y))),
];
/** Where on the map the pointer is. */
function spotAt({ currentTarget, clientX, clientY }: PointerEvent) {
  const box = currentTarget.getBoundingClientRect();
  const [x, y] = [(clientX - box.left) / box.width, (clientY - box.top) / box.height];
  return within(LEFT + ACROSS * x, TOP + DOWN * y);
}
/** Which way each key moves the pin. */
const WAYS: Record<string, Spot> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function Play({ board, send, finish }: Playing<PinCityBoard>) {
  const { ask, rounds, result } = board;
  const { at, last, busy, guess, next } = useRounds<PinCityBoard>({ board, send, finish });
  // A click or a tap puts the pin there, and a drag moves it. It is for the one city.
  const [placed, setPlaced] = useState<{ at: number; spot: Spot }>();
  const pin = placed?.at === at ? placed.spot : undefined;
  /** The pointer moving the pin, and where over the map its lens goes if it is a finger. */
  const [holding, setHolding] = useState<{
    at: number;
    pointer: number;
    lens?: { x: number; y: number };
  }>();
  const held = holding?.at === at ? holding : undefined;

  function hold(event: PointerEvent) {
    const { pointerId: pointer, pointerType, clientX, clientY, currentTarget } = event;
    const map = currentTarget.getBoundingClientRect();
    const room = currentTarget.closest('.beside')!.getBoundingClientRect();
    const over = lensAt(clientX, clientY, room);
    const lens = pointerType === 'touch' && { x: over.x - map.left, y: over.y - map.top };
    setHolding({ at, pointer, lens: lens || undefined });
    setPlaced({ at, spot: spotAt(event) });
  }
  const drop = ({ pointerId }: PointerEvent) => {
    if (held?.pointer === pointerId) setHolding(undefined);
  };
  /** Moves the pin by a key from where it is, or from the middle of the map: less with Shift. */
  function step(event: KeyboardEvent) {
    const way = WAYS[event.key];
    if (!way || last || busy || held) return;
    event.preventDefault();
    const [x, y] = pin ?? [LEFT + ACROSS / 2, TOP + DOWN / 2];
    const far = event.shiftKey ? 15 : 90;
    setPlaced({ at, spot: within(x + far * way[0], y + far * way[1]) });
  }

  const title = last ? `${last.city}, ${last.state}` : `Where’s ${ask}?`;
  return (
    <div className="pin-city">
      <Beside
        progress={
          <Progress
            round={at + 1}
            points={sum(rounds.map(({ points }) => points))}
            fills={rounds.map(
              ({ points }) => `linear-gradient(90deg, #1f9d6f ${points}%, var(--track) ${points}%)`,
            )}
          />
        }
        ask={title}
        board={
          <Map
            key={at}
            role={last ? 'img' : 'application'}
            aria-label={title}
            tabIndex={last ? undefined : 0}
            onKeyDown={step}
            data-open={!last}
            rounds={last && [last]}
            onPointerDown={(event) => {
              if (last || busy || held || event.button) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              hold(event);
            }}
            onPointerMove={(event) => {
              // In the frame of the move. React would leave it for the next.
              if (held?.pointer === event.pointerId) flushSync(() => hold(event));
            }}
            onPointerUp={drop}
            onPointerCancel={drop}
          >
            {!last &&
              pin &&
              (held?.lens ? (
                <Lens spot={pin} at={held.lens} />
              ) : (
                <Pin key={held ? 'held' : 'set'} spot={pin} />
              ))}
          </Map>
        }
      >
        {last ? (
          <Scored points={last.points} action={result ? 'See results' : 'Next city'} next={next}>
            <p className="away">{away(last.miles)}</p>
          </Scored>
        ) : (
          <button
            type="button"
            className="btn"
            data-ready={!!pin}
            disabled={!pin}
            // Not while a finger still has it.
            onClick={() => !held && void guess('pin', { pin })}
          >
            Lock in
          </button>
        )}
      </Beside>
    </div>
  );
}
