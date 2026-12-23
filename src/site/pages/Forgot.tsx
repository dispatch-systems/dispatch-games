import { ChevronDown } from 'lucide-react';
import { useState } from 'react';
import { useEntering } from '../entering.ts';
import { go, Link } from '../route.tsx';
import { EmailCode, type Proven } from '../ui/EmailCode.tsx';
import { Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';

/** What to do about a forgotten password: a manager makes a link, and whoever claimed the DSP
 * proves their email address. */
export function Forgot() {
  const [owns, setOwns] = useState(false);
  const [proven, setProven] = useState<Proven>();
  if (proven) return <NewPassword proven={proven} />;
  if (owns) return <EmailCode title="Reset password" back="/sign-in" proven={setProven} />;
  return (
    <Solo back="/sign-in">
      <h1>Forgot password</h1>
      <p className="dim">Ask a manager at your DSP for a reset link.</p>
      <Link className="btn" to="/sign-in">
        OK
      </Link>
      <button type="button" className="link" onClick={() => setOwns(true)}>
        I own the DSP
      </button>
    </Solo>
  );
}

function NewPassword({ proven: { pass, dsps } }: { proven: Proven }) {
  const [code, setCode] = useState(dsps[0]?.code);
  const dsp = dsps.find((each) => each.code === code);
  const enterBy = useEntering();
  if (!dsp)
    return (
      <Solo back="/sign-in">
        <h1>No DSP has this email</h1>
        <Link className="btn" to="/claim">
          Claim your DSP
        </Link>
      </Solo>
    );
  return (
    <Solo>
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
          await enterBy('/email/reset', { pass, ...by }, by);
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
        <Field label="Password" name="password" type="password" autoComplete="new-password" />
      </Form>
    </Solo>
  );
}
