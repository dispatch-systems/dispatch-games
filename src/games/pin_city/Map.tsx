import { useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode } from 'react';
import { MAP, type Spot } from './place.ts';
import type { PinCityRound } from './server.ts';
import states from './states.json';
import './map.css';

/** A part of the map: its left and top, and how far it goes across and down. */
export type View = readonly [left: number, top: number, across: number, down: number];
const [[left, right], [top, bottom]] = MAP;
export const WHOLE: View = [left, top, right - left, bottom - top];

export const away = (miles: number) => `${miles} ${miles === 1 ? 'mile' : 'miles'} off`;

/** The side of a city its name goes on, on a map this wide: away from the pin, or where there is
 * only room beside the pin, above or below the line to it. */
function side({ at: [x, y], pin, city }: PinCityRound, [left, , across]: View, width: number) {
  const place = (width * (x - left)) / across;
  const before = pin[0] > x;
  // Its letters at their widest, with the space around them.
  const name = 33 + 8.5 * city.length;
  if (name < (before ? place : width - place)) return before ? 'before' : 'after';
  return (before ? 'after ' : 'before ') + (pin[1] - y > 900 ? 'above' : 'below');
}

/** Where a spot is in the view, as its elements are placed. */
const at = ([x, y]: Spot, [left, top, across, down] = WHOLE) => ({
  left: `${(100 * (x - left)) / across}%`,
  top: `${(100 * (y - top)) / down}%`,
});

export const States = ({ lit }: { lit?: string }) =>
  Object.entries(states).map(([name, d]) => (
    <path key={name} d={d} className={name === lit ? 'lit' : undefined} />
  ));

export const Pin = ({ spot, view, faded }: { spot: Spot; view?: View; faded?: boolean }) => (
  <svg className="pin" viewBox="-20 -52 40 54" style={at(spot, view)} data-faded={faded}>
    <path d="M0 0C-5-15-18-23-18-34a18 18 0 0 1 36 0C18-23 5-15 0 0Z" />
    <circle cy={-34} r={7} />
  </svg>
);

/** The map, with the rounds played on it: the one `shown` over the others, its city named and its
 * state lit. Pins and names keep their size however large the map is. */
export function Map({
  view = WHOLE,
  rounds = [],
  shown = 0,
  children,
  ...rest
}: {
  view?: View;
  rounds?: PinCityRound[];
  shown?: number;
  children?: ReactNode;
} & HTMLAttributes<HTMLDivElement>) {
  const [, , across, down] = view;
  const root = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setWidth(entry!.contentRect.width));
    observer.observe(root.current!);
    return () => observer.disconnect();
  }, []);
  const turns = rounds.map((_, turn) => turn).filter((turn) => turn !== shown);
  if (rounds[shown]) turns.push(shown);
  return (
    <div ref={root} className="map board" style={{ aspectRatio: across / down }} {...rest}>
      <svg className="land" viewBox={view.join(' ')}>
        <States lit={rounds[shown]?.state} />
        {turns.map((turn) => {
          const { pin, at: city } = rounds[turn]!;
          return (
            <line
              key={turn}
              data-faded={turn !== shown}
              x1={pin[0]}
              y1={pin[1]}
              x2={city[0]}
              y2={city[1]}
            />
          );
        })}
      </svg>
      <div>
        {turns.map((turn) => {
          const [round, faded] = [rounds[turn]!, turn !== shown];
          return (
            <div key={turn}>
              <span className="city" style={at(round.at, view)} data-faded={faded}>
                {!faded && <b className={side(round, view, width)}>{round.city}</b>}
              </span>
              <Pin spot={round.pin} view={view} faded={faded} />
            </div>
          );
        })}
      </div>
      {children}
    </div>
  );
}
