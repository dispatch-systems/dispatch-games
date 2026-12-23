import { ask, isRefused } from '../ask.ts';
import { endDraft, useDraft } from '../draft.ts';
import { useEntering } from '../entering.ts';
import { Elsewhere, go, Link } from '../route.tsx';
import { useSession } from '../session.ts';
import { EmailCode, type Proving } from '../ui/EmailCode.tsx';
import { Account, DspFields, Form } from '../ui/Form.tsx';
import { Solo, Steps } from '../ui/Solo.tsx';

type Asked = 'name' | 'code' | 'station' | 'username' | 'first' | 'last';
const STEPS = 4;
const PAGES = { before: '/', email: '/claim', code: '/claim/code', after: '/claim/dsp' };

/** Puts a DSP on the site: its owner's email address, what it is called, and their sign-in. Each
 * step has an address of its own, `/claim/<step>`. */
export default function Claim({ step = 'email' }: { step?: string }) {
  const session = useSession();
  const [said, say] = useDraft<Proving & Record<Asked, string>>('claim');
  const enterBy = useEntering();

  // Back from Home leads here.
  if (said.done && session.is === 'player') return <Elsewhere to="/" />;
  if (step === 'email' || step === 'code')
    return (
      <EmailCode title="Your email" step={step} pages={PAGES} steps={STEPS} said={said} say={say} />
    );
  const { pass, name = '', code = '', station = '' } = said;
  if (!pass) return <Elsewhere to={PAGES.email} />;
  /** Has them prove it again where that was too long ago. The rest is as they said it. */
  const byPass = <Answer,>(sending: Promise<Answer>) =>
    sending.catch((failure: unknown) => {
      if (isRefused(failure, 'code_expired')) say({ pass: '' });
      throw failure;
    });

  if (step === 'taken')
    return <Taken code={code} dispute={() => byPass(ask('/claim/dispute', { pass, code }))} />;
  if (step === 'account' && code)
    return (
      <Solo back="/claim/dsp">
        <Steps at={4} of={STEPS} />
        <h1>Your sign-in</h1>
        <Form
          key="account"
          action="Create DSP"
          send={async ({ username = '', password = '', ...names }) => {
            const by = { code, username, password };
            try {
              await byPass(enterBy('/claim', { pass, name, station, ...by, ...names }, by));
            } catch (failure) {
              // Someone else took it since it was free.
              if (!isRefused(failure, 'code_taken')) throw failure;
              say({ username, ...names });
              return () => go('/claim/taken');
            }
            endDraft('claim');
            return () => go('/invite', { instead: true });
          }}
        >
          <Account said={said} />
        </Form>
      </Solo>
    );
  return (
    <Solo back={PAGES.email}>
      <Steps at={3} of={STEPS} />
      <h1>Your DSP</h1>
      <Form
        key="dsp"
        action="Continue"
        send={async (typed) => {
          const called = { ...typed, code: typed.code!.trim().toUpperCase() };
          say(called);
          try {
            await ask('/claim/check', called);
            return () => go('/claim/account');
          } catch (failure) {
            if (!isRefused(failure, 'code_taken')) throw failure;
            return () => go('/claim/taken');
          }
        }}
      >
        <DspFields dsp={{ name, code, station }} autoFocus />
      </Form>
    </Solo>
  );
}

/** For a DSP that is here already, whoever claimed it. */
const Taken = ({ code, dispute }: { code: string; dispute: () => Promise<unknown> }) => (
  <Solo back="/claim/dsp">
    <h1>{code} is already here</h1>
    <p className="dim">Ask a manager for the invite link.</p>
    <Link className="btn" to={`/${code.toLowerCase()}`}>
      Sign in
    </Link>
    <Form action="This is my DSP" done="Sent" quiet send={dispute} />
  </Solo>
);
