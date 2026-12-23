import { ChevronLeft } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from '../route.tsx';
import './solo.css';

/** A page with one thing to do. `back` is the page before it, or what goes a step back. */
export function Solo({ back, children }: { back?: string | (() => void); children: ReactNode }) {
  const label = (
    <>
      <ChevronLeft size={20} />
      Back
    </>
  );
  return (
    <main className="solo">
      <div className="card">
        {typeof back === 'string' && (
          <Link className="prev" to={back}>
            {label}
          </Link>
        )}
        {typeof back === 'function' && (
          <button type="button" className="prev" onClick={back}>
            {label}
          </button>
        )}
        {children}
      </div>
    </main>
  );
}

/** Which of a few steps this is. */
export function Steps({ at, of }: { at: number; of: number }) {
  return (
    <div
      className="steps"
      role="img"
      aria-label={`Step ${at} of ${of}`}
      style={{ gridTemplateColumns: `repeat(${of}, 1fr)` }}
    >
      {Array.from({ length: of }, (_, i) => (
        <i key={i} className={i < at ? 'on' : undefined} />
      ))}
    </div>
  );
}

/** A DSP, by its short code and name. */
export function DspChip({
  dsp: { code, name },
  big,
  children,
}: {
  dsp: { code: string; name: string };
  big?: boolean;
  children?: ReactNode;
}) {
  return (
    <div className={big ? 'dsp-chip big' : 'dsp-chip'}>
      <b className="code-box">{code}</b>
      <span>{name}</span>
      {children}
    </div>
  );
}
