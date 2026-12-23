import { useEffect, useState } from 'react';
import type { Dsp } from '../../api.ts';
import { ask } from '../ask.ts';
import { Link } from '../route.tsx';
import { lastDsp, load } from '../session.ts';
import { Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';

/** Signs in at the DSP of `code`, or at the last one here. */
export function SignIn({ code, back = '/' }: { code?: string; back?: string | (() => void) }) {
  const [dsp, setDsp] = useState(() => {
    const last = lastDsp();
    return !code || code.toUpperCase() === last?.code ? last : undefined;
  });
  const unknown = code && !dsp;
  useEffect(() => {
    if (unknown) ask<Dsp>(`/dsps/${encodeURIComponent(code)}`).then(setDsp, () => undefined);
  }, [unknown, code]);

  return (
    <Solo back={back}>
      <h1>Sign in</h1>
      {dsp && (
        <DspChip dsp={dsp}>
          <button type="button" className="link" onClick={() => setDsp(undefined)}>
            Change
          </button>
        </DspChip>
      )}
      <Form
        action="Sign in"
        send={async (said) => {
          await ask('/sign-in', { code: dsp?.code, ...said });
          await load();
        }}
      >
        {!dsp && (
          <Field
            label="DSP short code"
            name="code"
            defaultValue={code}
            className="upper"
            maxLength={16}
            autoCapitalize="characters"
            autoComplete="organization"
          />
        )}
        <Field label="Username" name="username" maxLength={16} autoComplete="username" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
      </Form>
      <Link className="link" to="/forgot">
        Forgot password
      </Link>
    </Solo>
  );
}
