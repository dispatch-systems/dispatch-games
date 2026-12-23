import { Elsewhere, go } from '../route.tsx';
import { useToday } from '../session.ts';
import { Invite } from '../ui/Invite.tsx';
import { Solo } from '../ui/Solo.tsx';

/** What comes after claiming a DSP: getting everyone else in. */
export default function InviteTeam() {
  const { dsp } = useToday().me;
  if (!dsp.invite) return <Elsewhere to="/" />;
  return (
    <Solo>
      <h1>Invite your team</h1>
      <Invite dsp={dsp} invite={dsp.invite} />
      <button type="button" className="btn" onClick={() => go('/', { instead: true })}>
        Start playing
      </button>
    </Solo>
  );
}
