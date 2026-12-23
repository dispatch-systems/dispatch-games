import { useEffect, useState } from 'react';
import type { Dsp } from '../../api.ts';
import { ask } from '../ask.ts';
import { Link } from '../route.tsx';
import { enter, lastDsp } from '../session.ts';
import { Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';

/** Signs in at the DSP of `code`, or at the last one here. */
export function SignIn({ code, back = '/' }: { code?: string; back?: string | (() => void) }) {
  const [dsp, setDsp] = useState(() => {
    const last = lastDsp();
    return !code || code.toUpperCase() === last?.code ? last : undefined;
  });
  // The code to look up, until they give one themselves.
  const [given, setGiven] = useState(dsp ? undefined : code);
  useEffect(() => {
    if (!given) return;
    let wanted = true;
    ask<Dsp>(`/dsps/${encodeURIComponent(given)}`).then(
      (found) => wanted && setDsp(found),
      () => undefined,
    );
    return () => {
      wanted = false;
    };
  }, [given]);

  return (
    <Solo back={back}>
      <h1>Sign in</h1>
      {dsp && (
        <DspChip dsp={dsp}>
          <button
            type="button"
            className="link"
            onClick={() => {
              setGiven(undefined);
              setDsp(undefined);
            }}
          >
            Change
          </button>
        </DspChip>
      )}
      <Form
        action="Sign in"
        send={async (said) => {
          await ask('/sign-in', { code: dsp?.code, ...said });
          await enter();
        }}
      >
        {!dsp && (
          <Field
            label="DSP short code"
            name="code"
            defaultValue={given}
            onInput={() => setGiven(undefined)}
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
