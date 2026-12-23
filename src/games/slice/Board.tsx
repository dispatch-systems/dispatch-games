import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { flushSync } from 'react-dom';
import type { Line, Point } from './cut.ts';
import { path, Pieces } from './Pieces.tsx';
import { across, lengthOf, nudged } from './pieces.ts';
import type { SliceRound } from './server.ts';

/** Any shorter is a tap, or a click whose mouse slipped, and no cut. */
const SHORT = 300;
/** Down the middle, where a line that keys draw starts. */
const MIDDLE: Line = [
  [2000, 0],
  [2000, 4000],
];
/** How far each key turns it, in degrees, and moves it aside. */
const WAYS: Record<string, [turn: number, aside: number]> = {
  ArrowLeft: [0, 50],
  ArrowRight: [0, -50],
  ArrowUp: [-2, 0],
  ArrowDown: [2, 0],
};

/** The shape, and the line being drawn over it. A finger swipes and lets go. A mouse clicks where
 * the cut starts and then where it ends, or drags as a finger does. Arrow keys turn and move a
 * line, less with Shift, and Enter cuts. */
export function Board({
  name,
  shape,
  round,
  slice,
  covered,
}: {
  name: string;
  shape: Point[];
  /** The cut made, once there is one. */
  round?: SliceRound;
  slice: (line: Line) => void;
  /** Whether something else is open over it, and has the keyboard. */
  covered: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null);
  /** From where the cut starts to where the pointer is, and whether that is a mouse. */
  const [drawing, setDrawing] = useState<{ line: Line; mouse: boolean }>();
  /** The pointer held down, none between a mouse's two clicks. */
  const held = useRef<number>(undefined);
  const drop = () => {
    held.current = undefined;
    setDrawing(undefined);
  };
  const onEscape = useEffectEvent(() => {
    if (!covered) drop();
  });
  useEffect(() => {
    const escape = ({ key }: globalThis.KeyboardEvent) => {
      if (key === 'Escape') onEscape();
    };
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, []);
  const at = (event: PointerEvent): Point => {
    const matrix = svg.current!.getScreenCTM()!.inverse();
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    return [x, y];
  };
  function finish(drawn: Line) {
    drop();
    slice(across(drawn));
  }
  function down(event: PointerEvent) {
    if (round || event.button || held.current !== undefined) return;
    const point = at(event);
    const mouse = event.pointerType === 'mouse';
    if (drawing?.mouse && mouse) {
      // The second click cuts. One back on the start takes the start away.
      const line: Line = [drawing.line[0], point];
      if (lengthOf(line) > SHORT) finish(line);
      else drop();
      return;
    }
    svg.current!.setPointerCapture(event.pointerId);
    held.current = event.pointerId;
    setDrawing({ line: [point, point], mouse });
  }
  function move(event: PointerEvent) {
    // Between a mouse's clicks nothing is held.
    const drawer = drawing?.mouse ? (held.current ?? event.pointerId) : held.current;
    if (!drawing || drawer !== event.pointerId) return;
    const line: Line = [drawing.line[0], at(event)];
    // In the frame of the move. React would leave it for the next.
    flushSync(() => setDrawing({ ...drawing, line }));
  }
  function up(event: PointerEvent) {
    if (!drawing || held.current !== event.pointerId) return;
    held.current = undefined;
    const line: Line = [drawing.line[0], at(event)];
    if (lengthOf(line) > SHORT) finish(line);
    else if (!drawing.mouse) drop();
  }
  function press(event: KeyboardEvent) {
    const way = WAYS[event.key];
    if (round || held.current !== undefined || !(way || event.key === 'Enter')) return;
    event.preventDefault();
    if (!way) return drawing && !drawing.mouse ? finish(drawing.line) : undefined;
    const [turn, aside] = way.map((each) => (event.shiftKey ? each / 10 : each));
    const line = drawing && !drawing.mouse ? drawing.line : MIDDLE;
    setDrawing({ line: nudged(line, turn!, aside!), mouse: false });
  }
  const start = drawing?.mouse ? drawing.line[0] : undefined;
  const drawn = drawing && lengthOf(drawing.line) > SHORT ? across(drawing.line) : undefined;
  return (
    <svg
      ref={svg}
      className="board"
      viewBox="0 0 4000 4000"
      role={round ? 'img' : 'application'}
      aria-label={name}
      tabIndex={round ? undefined : 0}
      onKeyDown={press}
      data-cut={!!round}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={(event) => {
        if (held.current === event.pointerId) drop();
      }}
    >
      {round ? (
        <Pieces round={round} labelled />
      ) : (
        <>
          <polygon className="whole" points={path(shape)} />
          {drawn && <line x1={drawn[0][0]} y1={drawn[0][1]} x2={drawn[1][0]} y2={drawn[1][1]} />}
          {start && <circle cx={start[0]} cy={start[1]} r={90} />}
        </>
      )}
    </svg>
  );
}
