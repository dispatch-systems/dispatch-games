import { Delete } from 'lucide-react';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState } from 'react';
import type { Playing } from '../screens.ts';
import { KEYS, letterMarks, typing } from './board.ts';
import { Cell, said, Sign } from './Cell.tsx';
import guesses from './guesses.txt?raw';
import { LETTERS } from './rules.ts';
import type { WordyBoard } from './server.ts';

/** The words a guess may be, so one that isn't is never sent. */
const WORDS = new Set(guesses.trim().split('\n'));

export function Play({ board, send, finish, contrast, covered }: Playing<WordyBoard>) {
  const [typed, setTyped] = useState('');
  // Counted, so that the row shakes again.
  const [refused, setRefused] = useState({ times: 0, isWord: true });
  const [sending, setSending] = useState(false);
  /** The row whose marks are being turned over. */
  const [fresh, setFresh] = useState<number>();
  const lastCell = useRef<HTMLSpanElement>(null);
  const over = !!board.result;

  async function press(key: string) {
    if (over || sending) return;
    if (key !== 'Enter') {
      setTyped(typing(typed, key));
      return setRefused({ times: 0, isWord: true });
    }
    const isWord = typed.length < LETTERS || WORDS.has(typed);
    if (typed.length < LETTERS || !isWord)
      return setRefused(({ times }) => ({ times: times + 1, isWord }));
    setSending(true);
    const next = await send('guess', { word: typed }).catch(() => undefined);
    setSending(false);
    if (!next) return;
    setTyped('');
    setFresh(next.guesses.length - 1);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (covered || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Enter') {
      // One of the page's other buttons is pressed by it.
      const { target } = event;
      if (target instanceof HTMLElement && target.closest('a, button:not(.keys *)')) return;
      event.preventDefault();
      if (event.repeat) return;
    }
    void press(event.key);
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event);
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  // The day is over once its last row has turned over. Without motion there is nothing to wait
  // for.
  const end = useEffectEvent(finish);
  useLayoutEffect(() => {
    if (!over) return;
    let here = true;
    const turning = lastCell.current?.getAnimations() ?? [];
    void Promise.allSettled(turning.map(({ finished }) => finished)).then(() => here && end());
    return () => {
      here = false;
    };
  }, [over, fresh]);

  const known = letterMarks(board.guesses);
  // The keys tell nothing the last row hasn't yet.
  const keys = over ? letterMarks(board.guesses.slice(0, -1)) : known;
  return (
    <div className="wordy playing-words" data-contrast={contrast}>
      <p className="said" role="status">
        {refused.isWord ? '' : 'Not a word'}
      </p>
      <div className="words">
        {Array.from({ length: board.limit }, (_, row) => {
          const guess = board.guesses[row];
          const open = !over && row === board.guesses.length;
          const word = guess?.word ?? (open ? typed : '');
          const looks = [
            'row',
            open && refused.times > 0 && 'refused',
            row === fresh && 'fresh',
            row === fresh && board.outcome === 'solved' && 'solved',
          ];
          return (
            <div
              key={open ? `open ${refused.times}` : row}
              className={looks.filter(Boolean).join(' ')}
            >
              {Array.from({ length: LETTERS }, (_, at) => (
                <Cell
                  key={at}
                  ref={row === fresh && at === LETTERS - 1 ? lastCell : undefined}
                  letter={word[at]}
                  mark={guess?.marks[at]}
                  best={known.get(word[at] ?? '')}
                  contrast={contrast}
                />
              ))}
            </div>
          );
        })}
      </div>
      <div className="keys" inert={over}>
        {KEYS.map((letters, row) => (
          <div key={letters}>
            {row === 2 && (
              <button type="button" className="wide" onClick={() => void press('Enter')}>
                Enter
              </button>
            )}
            {[...letters].map((letter) => (
              <button
                key={letter}
                type="button"
                className={keys.get(letter)}
                aria-label={said(letter, keys.get(letter))}
                onClick={() => void press(letter)}
              >
                {letter}
                {contrast && <Sign mark={keys.get(letter)} />}
              </button>
            ))}
            {row === 2 && (
              <button
                type="button"
                className="wide"
                aria-label="Delete"
                onClick={() => void press('Backspace')}
              >
                <Delete size={20} />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
