import { Delete } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Playing } from '../screens.ts';
import { useEnd } from '../shared/useEnd.ts';
import { KEYS, letterMarks, typing } from './board.ts';
import { Cell, said, Sign } from './Cell.tsx';
import { LETTERS } from './rules.ts';
import type { WordyBoard } from './server.ts';
import { isGuess } from './words.ts';

export function Play({ board, send, finish, contrast, covered }: Playing<WordyBoard>) {
  /** The letters typed for each guess, by its turn. */
  const [letters, setLetters] = useState<Record<number, string>>({});
  const typed = letters[board.turn] ?? '';
  // Counted, so that the row shakes again.
  const [refused, setRefused] = useState({ times: 0, isWord: true });
  /** The turn whose guess is being answered. It is answered once the board is at the next, in the
   * same moment, so that no letter falls between the two. */
  const [sent, setSent] = useState<number>();
  const sending = sent === board.turn;
  /** The rows from here on are guessed on this page, and turn their marks over. */
  const [first] = useState(board.guesses.length);
  const last = useRef<HTMLDivElement>(null);
  const over = !!board.result;

  async function press(key: string) {
    if (over) return;
    if (key !== 'Enter') {
      // While a guess is answered, they are for the one after it.
      const turn = board.turn + (sending ? 1 : 0);
      setLetters((all) => ({ ...all, [turn]: typing(all[turn] ?? '', key) }));
      return setRefused({ times: 0, isWord: true });
    }
    if (sending) return;
    const isWord = typed.length < LETTERS || isGuess(typed);
    if (typed.length < LETTERS || !isWord)
      return setRefused(({ times }) => ({ times: times + 1, isWord }));
    setSent(board.turn);
    const after = await send('guess', { word: typed }).catch(() => undefined);
    setSent(undefined);
    // The word stays where it wasn't sent, and where another tab was ahead with another.
    if (!after?.guesses.some(({ word }) => word === typed))
      setLetters({ [after?.turn ?? board.turn]: typed });
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (covered || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!/^([a-z]|Backspace|Enter)$/i.test(event.key)) return;
    if (event.key === 'Enter') {
      // One of the page's other buttons is pressed by it.
      const { target } = event;
      if (target instanceof HTMLElement && target.closest('a, button:not(.keys *)')) return;
    }
    // Backspace goes back a page in some browsers.
    event.preventDefault();
    if (event.key === 'Enter' && event.repeat) return;
    void press(event.key);
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event);
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  // The day is over once its last row has turned over.
  useEnd(over, last, finish);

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
            guess && row >= first && 'fresh',
            over && board.outcome === 'solved' && 'solved',
          ];
          return (
            <div
              key={open ? `open ${refused.times}` : row}
              ref={row === board.guesses.length - 1 ? last : undefined}
              className={looks.filter(Boolean).join(' ')}
            >
              {Array.from({ length: LETTERS }, (_, at) => (
                <Cell
                  key={at}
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
