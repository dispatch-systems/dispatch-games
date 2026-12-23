import { X } from 'lucide-react';
import { useEffect, useRef, type MouseEvent, type ReactNode } from 'react';
import './sheet.css';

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
  useEffect(() => {
    const shown = dialog.current!;
    shown.showModal();
    // Nothing on it is chosen yet.
    shown.focus();
    // The page behind it stays where it is, and as wide where its scrollbar goes.
    const { style, clientWidth } = document.documentElement;
    style.scrollbarGutter = clientWidth < innerWidth ? 'stable' : '';
    style.overflow = 'hidden';
    return () => {
      style.overflow = style.scrollbarGutter = '';
      shown.close();
    };
  }, []);
  // What is around it is the dialog itself, as its content covers all of the rest.
  const outside = (event: MouseEvent) => {
    if (event.target === dialog.current) close();
  };
  return (
    <dialog
      ref={dialog}
      className="sheet"
      tabIndex={-1}
      aria-label={title}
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
