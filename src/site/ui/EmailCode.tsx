import { useRef, useState } from 'react';
import { ask, isRefused } from '../ask.ts';
import type { Say } from '../draft.ts';
import { Elsewhere, go } from '../route.tsx';
import { Field, Form } from './Form.tsx';
import { Solo, Steps } from './Solo.tsx';

/** Someone who proves an address: when a code was last sent to it, and once they have, what says so
 * and the DSPs they claimed by it. What says so is empty once it was too long ago. */
export interface Proving {
  email: string;
  sent: number;
  pass: string;
  dsps: { code: string; name: string; username: string }[];
}

/** How long after a code is sent there is no need for another, in milliseconds. It works for 15
 * minutes. */
const FRESH = 10 * 60_000;

/** Proves an email address by the code sent to it, in two pages. */
export function EmailCode({
  title,
  step,
  pages,
  steps,
  said: { email = '', sent = 0, pass },
  say,
}: {
  title: string;
  step: 'email' | 'code';
  /** The addresses of both, and of the ones before and after them. */
  pages: Record<'before' | 'email' | 'code' | 'after', string>;
  /** How many steps all of it takes, of which these are the first two. */
  steps?: number;
  said: Partial<Proving>;
  say: Say<Proving>;
}) {
  /** How many codes they asked for here: each is typed into an empty field. */
  const [asked, setAsked] = useState(0);
  /** The code last sent by itself. */
  const tried = useRef('');

  if (step === 'email')
    return (
      <Solo back={pages.before}>
        {steps && <Steps at={1} of={steps} />}
        <h1>{title}</h1>
        <Form
          key="email"
          action="Send code"
          send={async (typed) => {
            const address = typed.email!.trim();
            const isSame = address === email;
            if (isSame && pass) return () => go(pages.after);
            const isNew = !isSame || Date.now() - sent > FRESH;
            if (isNew) {
              await ask('/email', { email: address }).catch((failure: unknown) => {
                // One is there already, though its answer was lost or another tab asked for it.
                if (!isRefused(failure, 'too_many_codes')) throw failure;
              });
            }
            return () => {
              if (isNew) say({ email: address, sent: Date.now(), pass: undefined });
              go(pages.code);
            };
          }}
        >
          <Field
            label="Email"
            name="email"
            type="email"
            defaultValue={email}
            autoComplete="email"
            autoFocus
          />
          {pass === '' && <Ended />}
        </Form>
      </Solo>
    );
  if (!email) return <Elsewhere to={pages.email} />;
  return (
    <Solo back={pages.email}>
      {steps && <Steps at={2} of={steps} />}
      <h1>Enter the code</h1>
      <p className="dim">Sent to {email}</p>
      <Form
        key={asked}
        action="Continue"
        send={async ({ digits = '' }) => {
          tried.current = digits;
          try {
            const proven = await ask<Pick<Proving, 'pass' | 'dsps'>>('/email/check', {
              email,
              code: digits,
            });
            // They may have gone back and given another address. The code itself is used up.
            say((before) => (before.email === email ? { ...proven, sent: 0 } : {}));
          } catch (failure) {
            // Another is sent now, however soon.
            if (isRefused(failure, 'code_expired')) say({ sent: 0 });
            throw failure;
          }
          // Back from there is to the address: the code works only once.
          return () => go(pages.after, { instead: true });
        }}
      >
        <Field
          label="Code"
          name="digits"
          unlabeled
          autoFocus
          className="digits"
          inputMode="numeric"
          autoComplete="one-time-code"
          onInput={({ currentTarget: input }) => {
            // It may be pasted with the words around it.
            const digits = input.value.replace(/\D/g, '').slice(0, 6);
            if (digits !== input.value) input.value = digits;
            if (digits.length === 6 && digits !== tried.current) input.form!.requestSubmit();
          }}
        />
      </Form>
      <Form
        action="Send again"
        done="Sent"
        quiet
        send={async () => {
          await ask('/email', { email });
          say({ sent: Date.now() });
          setAsked(asked + 1);
        }}
      />
    </Solo>
  );
}

const Ended = () => (
  <b className="error" role="alert">
    That took too long. Start again.
  </b>
);
