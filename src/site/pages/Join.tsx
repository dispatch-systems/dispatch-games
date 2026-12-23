import { useState } from 'react';
import type { Dsp, Player } from '../../api.ts';
import { isRefused } from '../ask.ts';
import { through, useAsked } from '../asked.ts';
import { inviteAt } from '../early.ts';
import { useEntering } from '../entering.ts';
import { Elsewhere, Link } from '../route.tsx';
import { askAs, enter, reload, useSession } from '../session.ts';
import { Account, Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';
import { Unreachable } from '../ui/Unreachable.tsx';
import { SignIn } from './SignIn.tsx';

interface Invited {
  code: string;
  invite: string;
}

/** Where an invite leads: to a new account at its DSP, to signing in for someone `known`, or to
 * moving there with the account they have. */
export function Join({ known, ...invited }: Invited & { known: boolean }) {
  const session = useSession();
  const page = `/${invited.code}/${invited.invite}`;
  const {
    answer: dsp,
    failed,
    again,
  } = useAsked<Dsp & { id: number }>(inviteAt(invited.code, invited.invite), 60_000);

  if (failed === 'no_invite' || failed === 'no_dsp') return <Ended />;
  if (!dsp) return failed ? <Unreachable again={again} /> : <Solo />;
  if (session.is === 'unknown') return session.failed ? <Unreachable again={reload} /> : <Solo />;
  if (session.is !== 'player' && session.is !== 'removed')
    return known ? (
      <SignIn at={dsp} back={page} />
    ) : (
      <New dsp={dsp} invited={invited} known={`${page}/sign-in`} />
    );
  const me = session.is === 'player' ? session.today.me : session.me;
  // Its link still has the short code the DSP had before.
  if (me.dsp.id === dsp.id && !me.removed)
    return (
      <Solo>
        <Elsewhere to="/" />
      </Solo>
    );
  return <Move me={me} dsp={dsp} invited={invited} />;
}

function New({ dsp, invited, known }: { dsp: Dsp; invited: Invited; known: string }) {
  const enterBy = useEntering();
  return (
    <Solo>
      <DspChip dsp={dsp} big />
      <h1>Join your team</h1>
      <Form
        action="Join"
        send={({ username = '', password = '', ...names }) => {
          const by = { code: dsp.code, username, password };
          return through(
            inviteAt(invited.code, invited.invite),
            enterBy('/join', { ...invited, ...by, ...names }, by),
          );
        }}
      >
        <Account />
      </Form>
      <Link className="link" to={known}>
        I already have an account
      </Link>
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
            await through(
              inviteAt(invited.code, invited.invite),
              askAs('/move', { ...invited, ...said }),
            );
          } catch (failure) {
            if (isRefused(failure, 'username_taken')) setRenames(true);
            throw failure;
          }
          await enter();
        }}
      >
        {renames && (
          <Field
            label="Username"
            name="username"
            defaultValue={me.username}
            maxLength={16}
            autoFocus
          />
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
