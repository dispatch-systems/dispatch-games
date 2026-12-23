import { useEffect, useState } from 'react';
import type { Dsp } from '../../api.ts';
import { ask, Refusal } from '../ask.ts';
import { Link } from '../route.tsx';
import { enter, lastDsp } from '../session.ts';
import { Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';

/** Signs in at the DSP of `code`, or at the last one here, or `at` one they were invited to. */
export function SignIn({ code, at, back = '/' }: { code?: string; at?: Dsp; back?: string }) {
  const [dsp, setDsp] = useState<Pick<Dsp, 'code' | 'name'> | undefined>(() => {
    const last = lastDsp();
    const asked = code?.toUpperCase();
    return !asked || asked === last?.code ? (last ?? at) : { code: asked, name: '' };
  });
  const unnamed = dsp?.name === '' && dsp.code;
  useEffect(() => {
    if (!unnamed) return;
    let wanted = true;
    ask<Dsp>(`/dsps/${encodeURIComponent(unnamed)}`).then(
      (found) => wanted && setDsp(found),
      // There is none, unless it only can't be asked.
      (failure) => wanted && failure instanceof Refusal && setDsp(undefined),
    );
    return () => {
      wanted = false;
    };
  }, [unnamed]);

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
          await enter(await ask('/sign-in', { code: dsp?.code, ...said }));
        }}
      >
        {!dsp && (
          <Field
            label="DSP short code"
            name="code"
            className="upper"
            maxLength={16}
            autoCapitalize="characters"
            autoComplete="organization"
            autoFocus
          />
        )}
        <Field
          label="Username"
          name="username"
          maxLength={16}
          autoComplete="username"
          autoFocus={!!dsp}
        />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
      </Form>
      <Link className="link" to="/forgot">
        Forgot password
      </Link>
    </Solo>
  );
}
