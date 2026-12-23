import { ChevronLeft, Printer } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { Players } from '../../api.ts';
import { useAsked } from '../asked.ts';
import { Elsewhere, Link } from '../route.tsx';
import { useToday } from '../session.ts';
import { inviteTo, Qr } from '../ui/Invite.tsx';
import { Retry } from '../ui/Unreachable.tsx';
import { daily } from './Home.tsx';
import './poster.css';

/** The DSP's invite on a sheet of paper, for a wall at the station. */
export default function Poster() {
  const today = useToday();
  const { dsp, role } = today.me;
  // It may have been replaced since the day was read, and paper stays up.
  const { answer, failed, again } = useAsked<Players>('/players', 60_000);
  const invite = answer?.invite;
  const asked = useRef(false);
  useEffect(() => {
    if (!invite || asked.current) return;
    asked.current = true;
    // Once its pictures are drawn.
    void Promise.all([...document.images].map((image) => image.decode()))
      .catch(() => undefined)
      .then(() => print());
  }, [invite]);
  if (role === 'player') return <Elsewhere to="/" />;
  return (
    <main className="poster">
      <div className="acts">
        <Link className="btn second" to="/players">
          <ChevronLeft size={18} />
          Players
        </Link>
        <button type="button" className="btn" disabled={!invite} onClick={() => print()}>
          <Printer size={18} />
          Print
        </button>
      </div>
      <div className="paper">
        <h1>{dsp.name}</h1>
        {invite ? <Qr of={inviteTo(dsp, invite)} /> : failed && <Retry again={again} />}
        <h2>Scan to play</h2>
        <div>
          {daily(today).map(({ id, color, cover }) => (
            <img key={id} src={cover} alt="" style={{ background: color }} />
          ))}
        </div>
      </div>
    </main>
  );
}
