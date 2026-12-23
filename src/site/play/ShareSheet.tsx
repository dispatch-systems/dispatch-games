import { Copy, Download, Image as Picture, Share2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Game } from '../../games/index.ts';
import type { Shared } from '../../games/screens.ts';
import { Sheet } from '../ui/Sheet.tsx';
import './share-sheet.css';

const TYPE = 'image/png';

/** A result to send someone, as a picture where the game draws one, and in words. */
export function ShareSheet({
  game,
  shared: { text, draw },
  close,
}: {
  game: Game;
  shared: Shared;
  close: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [picture, setPicture] = useState<File>();
  const [done, setDone] = useState('');
  useEffect(() => {
    const on = canvas.current;
    if (!on || !draw) return;
    let here = true;
    // Its letters are the page's own, so nothing waits for them.
    void document.fonts.ready.then(() => {
      if (!here) return;
      draw(on);
      // Making a file of it holds the page up, so the sheet is shown first.
      requestAnimationFrame(() =>
        setTimeout(() => {
          if (!here) return;
          on.toBlob((blob) => {
            if (here && blob) setPicture(new File([blob], `${game.name}.png`, { type: TYPE }));
          }, TYPE);
        }),
      );
    });
    return () => {
      here = false;
    };
  }, [draw, game]);

  const save = (picture: File) => {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(picture);
    link.download = picture.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
  };
  const send = picture ? { files: [picture] } : { text };
  const doing = (name: string, what: () => Promise<unknown>) => () =>
    void what().then(
      () => setDone(name),
      // They thought better of it, or the browser won't.
      () => undefined,
    );

  return (
    <Sheet title="Share" close={close}>
      <div className="share-result">
        {draw ? (
          <canvas ref={canvas} role="img" aria-label={text} width={1800} height={1200} />
        ) : (
          <pre>{text}</pre>
        )}
        {navigator.canShare?.(send) && (
          <button
            type="button"
            className="btn"
            onClick={doing('share', () => navigator.share(send))}
          >
            <Share2 size={18} />
            Share
          </button>
        )}
        <div className={draw ? 'pair' : undefined}>
          {draw && typeof ClipboardItem === 'function' && (
            <button
              type="button"
              className="btn second"
              disabled={!picture}
              onClick={doing('picture', () =>
                navigator.clipboard.write([new ClipboardItem({ [TYPE]: picture! })]),
              )}
            >
              <Picture size={18} />
              {done === 'picture' ? 'Copied' : 'Copy picture'}
            </button>
          )}
          <button
            type="button"
            className="btn second"
            onClick={doing('text', () => navigator.clipboard.writeText(text))}
          >
            <Copy size={18} />
            {done === 'text' ? 'Copied' : 'Copy text'}
          </button>
        </div>
        {draw && (
          <button
            type="button"
            className="btn second"
            disabled={!picture}
            onClick={() => save(picture!)}
          >
            <Download size={18} />
            Save picture
          </button>
        )}
      </div>
    </Sheet>
  );
}
