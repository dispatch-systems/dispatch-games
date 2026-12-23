import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { Refusal } from '../ask.ts';
import { endDraft, useDraft } from '../draft.ts';
import { useEntering } from '../entering.ts';
import { Elsewhere, go, Link } from '../route.tsx';
import { EmailCode, type Proving } from '../ui/EmailCode.tsx';
import { Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';

const PAGES = {
  before: '/forgot',
  email: '/forgot/email',
  code: '/forgot/code',
  after: '/forgot/password',
};

const ENDED = ['code_expired', 'no_dsp', 'changed'];

/** What to do about a forgotten password: a manager makes a link, and whoever claimed the DSP
 * proves their email address, a page for each step at `/forgot/<step>`. */
export default function Forgot({ step }: { step?: string }) {
  const [said, say] = useDraft<Proving>('forgot');
  if (step === 'email' || step === 'code')
    return <EmailCode title="Reset password" step={step} pages={PAGES} said={said} say={say} />;
  if (step) {
    const { pass, dsps = [] } = said;
    if (!pass) return <Elsewhere to={PAGES.email} />;
    return <NewPassword pass={pass} dsps={dsps} ended={() => say({ pass: '' })} />;
  }
  return (
    <Solo back="/sign-in">
      <h1>Forgot password</h1>
      <p className="dim">Ask a manager at your DSP for a reset link.</p>
      <Link className="btn" to="/sign-in">
        OK
      </Link>
      <Link className="link" to={PAGES.email}>
        I own the DSP
      </Link>
    </Solo>
  );
}

function NewPassword({
  pass,
  dsps,
  ended,
}: Pick<Proving, 'pass' | 'dsps'> & {
  /** Where it was too long ago that they proved their address, or the DSP was changed since. */
  ended: () => void;
}) {
  const [code, setCode] = useState(dsps[0]?.code);
  const dsp = dsps.find((each) => each.code === code);
  const enterBy = useEntering();
  if (!dsp)
    return (
      <Solo back={PAGES.email}>
        <h1>No DSP has this email</h1>
        <Link className="btn" to="/claim">
          Claim your DSP
        </Link>
      </Solo>
    );
  return (
    <Solo back={PAGES.email}>
      <h1>New password</h1>
      {dsps.length === 1 ? (
        <DspChip dsp={dsp} />
      ) : (
        <label className="select">
          <select aria-label="DSP" value={code} onChange={(event) => setCode(event.target.value)}>
            {dsps.map((each) => (
              <option key={each.code} value={each.code}>
                {each.code}, {each.name}
              </option>
            ))}
          </select>
          <ChevronDown size={18} />
        </label>
      )}
      <Form
        action="Save"
        send={async ({ password = '' }) => {
          const by = { code: dsp.code, username: dsp.username, password };
          await enterBy('/email/reset', { pass, ...by }, by).catch((failure: unknown) => {
            if (failure instanceof Refusal && ENDED.includes(failure.code)) ended();
            throw failure;
          });
          endDraft('forgot');
          go('/', { instead: true });
        }}
      >
        <Field
          label="Username"
          name="username"
          value={dsp.username}
          readOnly
          autoComplete="username"
        />
        <Field
          label="Password"
          name="password"
          type="password"
          autoComplete="new-password"
          autoFocus
        />
      </Form>
    </Solo>
  );
}
