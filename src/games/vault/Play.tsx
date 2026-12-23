import { Delete, Lightbulb } from 'lucide-react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import type { Playing } from '../screens.ts';
import { useEnd } from '../shared/useEnd.ts';
import { Attempt } from './Attempt.tsx';
import { BLANK, cursor, enter, wrong, type Entry } from './entry.ts';
import { Hints } from './Hints.tsx';
import type { VaultBoard } from './server.ts';

const KEYS = [...'123456789', 'Backspace', '0', 'Enter'];

export function Play({ board, send, finish, covered }: Playing<VaultBoard>) {
  const { guesses, limit, hints } = board;
  // Digits are entered for one attempt, and gone with it.
  const [entered, setEntered] = useState<Entry & { attempt: number }>({ attempt: 0, code: BLANK });
  const entry = entered.attempt === guesses.length ? entered : { code: BLANK };
  const [fault, setFault] = useState<string>();
  const [sending, setSending] = useState(false);
  const [hinting, setHinting] = useState(false);
  /** The attempts from here on are made on this page, and come in as they are. */
  const [first] = useState(guesses.length);
  const last = useRef<HTMLOListElement>(null);
  const over = !!board.result;
  useEnd(over, last, finish);

  const change = (next: Entry) => {
    if (over || sending) return;
    setEntered({ ...next, attempt: guesses.length });
    setFault(undefined);
  };
  async function press(key: string) {
    if (key !== 'Enter') return change(enter(entry, key));
    if (over || sending) return;
    const { code } = entry;
    const why = wrong(
      code,
      guesses.map((guess) => guess.code),
    );
    setFault(why);
    if (why) return;
    setSending(true);
    await send('guess', { code }).catch(() => undefined);
    setSending(false);
  }

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (covered || hinting || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!KEYS.includes(event.key)) return;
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
              onClick={() => change({ ...entry, picked: at })}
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
            <button type="button" className="btn second slim" onClick={() => setHinting(true)}>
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
          {KEYS.map((key) => (
            <button
              key={key}
              type="button"
              className={key === 'Enter' ? 'btn' : undefined}
              aria-label={key === 'Backspace' ? 'Delete' : undefined}
              onClick={() => void press(key)}
            >
              {key === 'Backspace' ? <Delete size={24} /> : key === 'Enter' ? 'Unlock' : key}
            </button>
          ))}
        </div>
      </div>
      {hinting && <Hints board={board} send={send} close={() => setHinting(false)} />}
    </div>
  );
}
