import { Delete, Lightbulb } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Playing } from '../screens.ts';
import { Key } from '../shared/Key.tsx';
import { useEnd } from '../shared/useEnd.ts';
import { Attempt } from './Attempt.tsx';
import { BLANK, cursor, enter, wrong, type Entry } from './entry.ts';
import { Hints } from './Hints.tsx';
import type { VaultBoard } from './server.ts';

const DIGITS = [...'123456789', 'Backspace', '0'];

export function Play({ board, send, finish, covered }: Playing<VaultBoard>) {
  const { guesses, limit, hints } = board;
  /** The digits entered for each attempt. */
  const [entries, setEntries] = useState<Record<number, Entry>>({});
  const entry = entries[guesses.length] ?? { code: BLANK };
  const [fault, setFault] = useState<string>();
  /** The attempt being answered. It is once the board has it, in the same moment, so that no digit
   * falls between the two. */
  const [sent, setSent] = useState<number>();
  const sending = sent === guesses.length;
  const [hinting, setHinting] = useState(false);
  /** The attempts from here on are made on this page, and come in as they are. */
  const [first] = useState(guesses.length);
  const last = useRef<HTMLOListElement>(null);
  const over = !!board.result;
  useEnd(over, last, finish);

  const change = (next: (entry: Entry) => Entry) => {
    if (over) return;
    // While an attempt is answered, they are for the one after it.
    const attempt = guesses.length + (sending ? 1 : 0);
    setEntries((all) => ({ ...all, [attempt]: next(all[attempt] ?? { code: BLANK }) }));
    setFault(undefined);
  };
  async function press(key: string) {
    if (key !== 'Enter') return change((entry) => enter(entry, key));
    if (over || sending) return;
    const { code } = entry;
    const why = wrong(
      code,
      guesses.map((guess) => guess.code),
    );
    setFault(why);
    if (why) return;
    setSent(guesses.length);
    const after = await send('guess', { code }).catch(() => undefined);
    setSent(undefined);
    // The code stays where it wasn't sent, and where another tab was ahead with another.
    if (!after?.guesses.some((guess) => guess.code === code))
      setEntries({ [(after ?? board).guesses.length]: entry });
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (covered || hinting || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key !== 'Enter' && !DIGITS.includes(event.key)) return;
    if (event.key === 'Enter') {
      // One of the page's other buttons is pressed by it.
      const { target } = event;
      if (target instanceof HTMLElement && target.closest('a, button:not(.pad *, .code *)')) return;
    }
    event.preventDefault();
    if (event.key === 'Enter' && event.repeat) return;
    void press(event.key);
  });
  useEffect(() => {
    const key = (event: KeyboardEvent) => onKey(event);
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, []);

  const left = limit - guesses.length;
  return (
    <div className="vault">
      <div>
        <div className="code">
          {[...entry.code].map((digit, at) => (
            <button
              key={at}
              type="button"
              aria-pressed={!over && cursor(entry) === at}
              aria-label={`Digit ${at + 1}${digit === '-' ? '' : `, ${digit}`}`}
              onClick={() => !sending && change((entry) => ({ ...entry, picked: at }))}
            >
              {digit === '-' ? '' : digit}
            </button>
          ))}
          <p className="error" role="alert">
            {fault}
          </p>
        </div>
        <div className="tries">
          <header>
            <strong role="status">{left === 1 ? '1 attempt left' : `${left} attempts left`}</strong>
            <button
              type="button"
              className="btn second slim"
              // The keyboard stays with the game.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => setHinting(true)}
            >
              <Lightbulb size={17} />
              {hints.length ? `Hints (${hints.length})` : 'Hint'}
            </button>
          </header>
          <ol ref={last}>
            {Array.from({ length: limit }, (_, at) => (
              <Attempt key={at} guess={guesses[at]} fresh={at >= first && at < guesses.length} />
            ))}
          </ol>
        </div>
        <div className="pad" inert={over}>
          {DIGITS.map((key) => (
            <Key
              key={key}
              aria-label={key === 'Backspace' ? 'Delete' : undefined}
              onPress={() => void press(key)}
            >
              {key === 'Backspace' ? <Delete size={24} /> : key}
            </Key>
          ))}
          <button type="button" className="btn" onClick={() => void press('Enter')}>
            Unlock
          </button>
        </div>
      </div>
      {hinting && <Hints board={board} send={send} close={() => setHinting(false)} />}
    </div>
  );
}
