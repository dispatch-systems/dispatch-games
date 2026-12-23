import { X } from 'lucide-react';
import { useLayoutEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import './sheet.css';

/** The longest between the two taps of a double one, in milliseconds. */
const DOUBLE = 300;

/** A small page over this one: in the middle of a wide screen, and from the foot of a phone's. */
export function Sheet({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const shown = dialog.current!;
    shown.showModal();
    // The page behind it stays where it is, and as wide where its scrollbar goes.
    const { style, clientWidth } = document.documentElement;
    style.scrollbarGutter = clientWidth < innerWidth ? 'stable' : '';
    style.overflow = 'hidden';
    return () => {
      style.overflow = style.scrollbarGutter = '';
      // While it is still on the page, or the keyboard isn't put back where it was.
      shown.close();
    };
  }, []);
  /** When what it now shows came up. */
  const since = useRef(0);
  useLayoutEffect(() => {
    since.current = performance.now();
    // Nothing on it is chosen yet, nor on another it turns into.
    dialog.current!.focus();
  }, [title]);
  // The second of two quick taps is for what was there before it, not for what it now asks.
  const isEarly = ({ timeStamp }: MouseEvent) => timeStamp - since.current < DOUBLE;
  const press = (event: MouseEvent) => {
    if (!isEarly(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  // What is around it is the dialog itself, as its content covers all of the rest.
  const outside = (event: MouseEvent) => {
    if (event.target === dialog.current && !isEarly(event)) close();
  };
  return (
    <dialog
      ref={dialog}
      className="sheet"
      tabIndex={-1}
      aria-label={title}
      onClickCapture={press}
      onMouseDown={outside}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
    >
      <div>
        <header>
          <h2>{title}</h2>
          <button type="button" className="round" aria-label="Close" onClick={close}>
            <X size={22} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
