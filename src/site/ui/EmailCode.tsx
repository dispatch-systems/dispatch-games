import { useState } from 'react';
import { ask } from '../ask.ts';
import { Field, Form } from './Form.tsx';
import { Solo, Steps } from './Solo.tsx';

/** Someone who proved an address: what says so, and the DSPs they claimed by it. */
export interface Proven {
  pass: string;
  dsps: { code: string; name: string; username: string }[];
}

/** Proves an email address by the code sent to it. */
export function EmailCode({
  title,
  back,
  steps,
  proven,
}: {
  title: string;
  /** The page before it. */
  back: string;
  /** How many steps all of it takes, of which these are the first two. */
  steps?: number;
  proven: (by: Proven) => void;
}) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);

  if (!sent)
    return (
      <Solo back={back}>
        {steps && <Steps at={1} of={steps} />}
        <h1>{title}</h1>
        <Form
          key="email"
          action="Send code"
          send={async (said) => {
            // The code already sent there still works, and another isn't sent so soon.
            if (said.email !== email) await ask('/email', said);
            setEmail(said.email!);
            setSent(true);
          }}
        >
          <Field
            label="Email"
            name="email"
            type="email"
            defaultValue={email}
            autoComplete="email"
          />
        </Form>
      </Solo>
    );
  return (
    <Solo back={() => setSent(false)}>
      {steps && <Steps at={2} of={steps} />}
      <h1>Enter the code</h1>
      <p className="dim">Sent to {email.trim()}</p>
      <Form
        key="code"
        action="Continue"
        send={async ({ digits }) =>
          proven(await ask<Proven>('/email/check', { email, code: digits }))
        }
      >
        <Field
          label="Code"
          name="digits"
          unlabeled
          autoFocus
          className="digits"
          inputMode="numeric"
          maxLength={7}
          autoComplete="one-time-code"
        />
      </Form>
      <Form action="Send again" done="Sent" quiet send={() => ask('/email', { email })} />
    </Solo>
  );
}
