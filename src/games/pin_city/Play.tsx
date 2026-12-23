import { useState, type PointerEvent } from 'react';
import type { Playing } from '../screens.ts';
import { Beside, Scored } from '../shared/Beside.tsx';
import { Progress } from '../shared/Progress.tsx';
import { sum } from '../shared/scores.ts';
import { useRounds } from '../shared/useRounds.ts';
import { Lens, lensAt } from './Lens.tsx';
import { away, Map, Pin, WHOLE } from './Map.tsx';
import type { Spot } from './place.ts';
import type { PinCityBoard } from './server.ts';

/** Where on the map the pointer is, or the nearest edge when it is beyond it. */
function spotAt({ currentTarget, clientX, clientY }: PointerEvent): Spot {
  const box = currentTarget.getBoundingClientRect();
  const [left, top, across, down] = WHOLE;
  const along = (part: number) => Math.min(1, Math.max(0, part));
  return [
    Math.round(left + across * along((clientX - box.left) / box.width)),
    Math.round(top + down * along((clientY - box.top) / box.height)),
  ];
}

export function Play({ board, send, finish }: Playing<PinCityBoard>) {
  const { ask, rounds, result } = board;
  const { at, last, busy, guess, next } = useRounds<PinCityBoard>({ board, send, finish });
  // A click or a tap puts the pin there, and a drag moves it. It is for the one city.
  const [placed, setPlaced] = useState<{ at: number; spot: Spot }>();
  const pin = placed?.at === at ? placed.spot : undefined;
  /** The pointer moving the pin, and where over the map its lens goes if it is a finger. */
  const [held, setHeld] = useState<{ pointer: number; lens?: { x: number; y: number } }>();

  function hold(event: PointerEvent) {
    const { pointerId: pointer, pointerType, clientX, clientY, currentTarget } = event;
    const map = currentTarget.getBoundingClientRect();
    const room = currentTarget.closest('.beside')!.getBoundingClientRect();
    const over = lensAt(clientX, clientY, room);
    const lens = pointerType === 'touch' && { x: over.x - map.left, y: over.y - map.top };
    setHeld({ pointer, lens: lens || undefined });
    setPlaced({ at, spot: spotAt(event) });
  }
  const drop = ({ pointerId }: PointerEvent) => {
    if (held?.pointer === pointerId) setHeld(undefined);
  };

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
            role="img"
            aria-label={title}
            data-open={!last}
            rounds={last && [last]}
            onPointerDown={(event) => {
              if (last || busy || held || event.button) return;
              event.currentTarget.setPointerCapture(event.pointerId);
              hold(event);
            }}
            onPointerMove={(event) => {
              if (held?.pointer === event.pointerId) hold(event);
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
            onClick={() => void guess('pin', { pin })}
          >
            Lock in
          </button>
        )}
      </Beside>
    </div>
  );
}
