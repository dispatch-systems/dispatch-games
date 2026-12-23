import { useState } from 'react';
import { ask, Refusal } from '../ask.ts';
import { useEntering } from '../entering.ts';
import { Elsewhere, go, Link } from '../route.tsx';
import { useSession } from '../session.ts';
import { EmailCode } from '../ui/EmailCode.tsx';
import { Account, DspFields, Form } from '../ui/Form.tsx';
import { Invite, useInvite } from '../ui/Invite.tsx';
import { Solo, Steps } from '../ui/Solo.tsx';
import { Retry } from '../ui/Unreachable.tsx';

const STEPS = 4;

/** Puts a DSP on the site: its owner's email address, what it is called, and their sign-in. */
export default function Claim() {
  const [pass, setPass] = useState('');
  const [at, setAt] = useState<'dsp' | 'taken' | 'account' | 'ready'>('dsp');
  const [dsp, setDsp] = useState({ name: '', code: '', station: '' });
  const enterBy = useEntering();

  if (at === 'ready') return <Ready />;
  if (!pass)
    return (
      <EmailCode
        title="Your email"
        back="/"
        steps={STEPS}
        proven={(proven) => setPass(proven.pass)}
      />
    );
  if (at === 'taken') return <Taken code={dsp.code} pass={pass} back={() => setAt('dsp')} />;
  if (at === 'account')
    return (
      <Solo back={() => setAt('dsp')}>
        <Steps at={4} of={STEPS} />
        <h1>Your sign-in</h1>
        <Form
          key="account"
          action="Create DSP"
          send={async ({ username = '', password = '', ...names }) => {
            const by = { code: dsp.code, username, password };
            await enterBy('/claim', { pass, ...dsp, ...by, ...names }, by);
            setAt('ready');
          }}
        >
          <Account />
        </Form>
      </Solo>
    );
  return (
    <Solo>
      <Steps at={3} of={STEPS} />
      <h1>Your DSP</h1>
      <Form
        key="dsp"
        action="Continue"
        send={async ({ name = '', code = '', station = '' }) => {
          const called = { name, code: code.trim().toUpperCase(), station };
          setDsp(called);
          try {
            await ask('/claim/check', called);
            setAt('account');
          } catch (failure) {
            if (!(failure instanceof Refusal && failure.code === 'code_taken')) throw failure;
            setAt('taken');
          }
        }}
      >
        <DspFields dsp={dsp} />
      </Form>
    </Solo>
  );
}

/** For a DSP that is here already, whoever claimed it. */
function Taken({ code, pass, back }: { code: string; pass: string; back: () => void }) {
  return (
    <Solo back={back}>
      <h1>{code} is already here</h1>
      <p className="dim">Ask a manager for the invite link.</p>
      <Link className="btn" to={`/${code.toLowerCase()}`}>
        Sign in
      </Link>
      <Form
        action="This is my DSP"
        done="Sent"
        quiet
        send={() => ask('/claim/dispute', { pass, code })}
      />
    </Solo>
  );
}

/** The last of it: getting everyone else in. */
function Ready() {
  const session = useSession();
  const { invite, failed, again } = useInvite();
  if (session.is !== 'player') return <Elsewhere to="/" />;
  return (
    <Solo>
      <h1>Invite your team</h1>
      {failed && !invite ? (
        <Retry again={again} />
      ) : (
        <Invite dsp={session.today.me.dsp} invite={invite} />
      )}
      <button type="button" className="btn" onClick={() => go('/', { instead: true })}>
        Start playing
      </button>
    </Solo>
  );
}
