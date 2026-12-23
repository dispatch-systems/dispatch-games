import { useState } from 'react';
import type { Dsp, Player } from '../../api.ts';
import { Refusal } from '../ask.ts';
import { through, useAsked } from '../asked.ts';
import { useEntering } from '../entering.ts';
import { Elsewhere, go, Link } from '../route.tsx';
import { askAs, enter, reload, useSession } from '../session.ts';
import { Account, Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';
import { Unreachable } from '../ui/Unreachable.tsx';
import { SignIn } from './SignIn.tsx';

interface Invited {
  code: string;
  invite: string;
}

/** Where an invite leads: to a new account at its DSP, or to moving there with the old one. */
export function Join(invited: Invited) {
  const session = useSession();
  const [known, setKnown] = useState(false);
  const { answer: dsp, failed, again } = useAsked<Dsp>(addressOf(invited), 60_000);

  if (failed === 'no_invite' || failed === 'no_dsp') return <Ended />;
  if (!dsp) return failed ? <Unreachable again={again} /> : null;
  if (session.is === 'unknown') return session.failed && <Unreachable again={reload} />;
  if (session.is === 'nobody')
    return known ? (
      <SignIn back={() => setKnown(false)} />
    ) : (
      <New dsp={dsp} invited={invited} known={() => setKnown(true)} />
    );
  const me = session.is === 'player' ? session.today.me : session.me;
  if (me.dsp.code === dsp.code && !me.removed) return <Elsewhere to="/" />;
  return <Move me={me} dsp={dsp} invited={invited} />;
}
const addressOf = ({ code, invite }: Invited) =>
  `/dsps/${encodeURIComponent(code)}/${encodeURIComponent(invite)}`;

function New({ dsp, invited, known }: { dsp: Dsp; invited: Invited; known: () => void }) {
  const enterBy = useEntering();
  return (
    <Solo>
      <DspChip dsp={dsp} big />
      <h1>Join your team</h1>
      <Form
        action="Join"
        send={({ username = '', password = '', ...names }) => {
          const by = { code: dsp.code, username, password };
          return through(addressOf(invited), enterBy('/join', { ...invited, ...by, ...names }, by));
        }}
      >
        <Account />
      </Form>
      <button type="button" className="link" onClick={known}>
        I already have an account
      </button>
    </Solo>
  );
}

function Move({ me, dsp, invited }: { me: Player; dsp: Dsp; invited: Invited }) {
  // Asked for only when someone there has theirs.
  const [renames, setRenames] = useState(false);
  return (
    <Solo>
      <h1>Move to {dsp.name}?</h1>
      <DspChip dsp={{ code: dsp.code, name: `${dsp.name}, ${dsp.station}` }} big />
      <Form
        action="Move"
        send={async (said) => {
          try {
            await through(addressOf(invited), askAs('/move', { ...invited, ...said }));
          } catch (failure) {
            if (failure instanceof Refusal && failure.code === 'username_taken') setRenames(true);
            throw failure;
          }
          await enter();
          go('/', { instead: true });
        }}
      >
        {renames && (
          <Field label="Username" name="username" defaultValue={me.username} maxLength={16} />
        )}
      </Form>
      {!me.removed && (
        <Link className="btn second" to="/">
          Stay at {me.dsp.code}
        </Link>
      )}
    </Solo>
  );
}

const Ended = () => (
  <Solo>
    <h1>This invite has ended</h1>
    <p className="dim">Ask a manager at your DSP for a new one.</p>
    <Link className="btn" to="/">
      OK
    </Link>
  </Solo>
);
