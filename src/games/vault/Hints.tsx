import { useState } from 'react';
import { Sheet } from '../../site/ui/Sheet.tsx';
import { Refusal } from '../../site/ask.ts';
import type { Playing } from '../screens.ts';
import type { VaultBoard } from './server.ts';

/** The hints taken so far, and another for its price. */
export function Hints({
  board: { hints, hintLimit },
  send,
  close,
}: Pick<Playing<VaultBoard>, 'board' | 'send'> & { close: () => void }) {
  const [state, setState] = useState<'ready' | 'asking' | 'unsent' | 'settled'>('ready');
  const left = hintLimit - hints.length;
  async function ask() {
    if (state === 'asking') return;
    setState('asking');
    try {
      setState((await send('hint')) ? 'ready' : 'unsent');
    } catch (failure) {
      // Nothing is left to say when only one code fits what is known.
      setState(failure instanceof Refusal && failure.code === 'one_code' ? 'settled' : 'unsent');
    }
  }
  return (
    <Sheet title="Hints" close={close}>
      {hints.length > 0 && (
        <ol className="hints" aria-live="polite">
          {hints.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ol>
      )}
      {state === 'settled' ? (
        <p>Only one code fits. No points taken.</p>
      ) : (
        left > 0 && (
          <>
            <p className="dim">
              {left} of {hintLimit} left
            </p>
            <button type="button" className="btn" onClick={() => void ask()}>
              Show a hint (−2 points)
            </button>
          </>
        )
      )}
      {state === 'unsent' && (
        <b className="error" role="alert">
          Couldn’t connect. Try again.
        </b>
      )}
    </Sheet>
  );
}
