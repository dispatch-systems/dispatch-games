import { ChevronLeft } from 'lucide-react';
import { useState } from 'react';
import type { Arrival } from '../../api.ts';
import { arrive } from '../trade.ts';
import { Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';

/** What someone is asked the first time they come from their dashboard: what to be called, or which
 * account at their DSP is theirs. */
export default function Arrive({ arrival }: { arrival: Arrival }) {
  const { pass, dsp, username, connects } = arrival;
  const [known, setKnown] = useState(false);
  if (known)
    return (
      <Solo>
        <button type="button" className="prev" onClick={() => setKnown(false)}>
          <ChevronLeft size={20} />
          Back
        </button>
        <DspChip dsp={dsp} big />
        <h1>Sign in</h1>
        <Form
          key="known"
          action="Start playing"
          send={(said) => arrive('connect', { ...said, pass })}
        >
          <Field
            label="Username"
            name="username"
            maxLength={16}
            autoComplete="username"
            autoFocus
          />
          <Field label="Password" name="password" type="password" autoComplete="current-password" />
        </Form>
      </Solo>
    );
  return (
    <Solo>
      <DspChip dsp={dsp} big />
      <h1>Pick a username</h1>
      <Form key="new" action="Start playing" send={(said) => arrive('join', { ...said, pass })}>
        <Field
          label="Username"
          name="username"
          defaultValue={username}
          maxLength={16}
          autoComplete="username"
        />
      </Form>
      {connects && (
        <button type="button" className="link" onClick={() => setKnown(true)}>
          I already have an account
        </button>
      )}
    </Solo>
  );
}
