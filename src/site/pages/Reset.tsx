import { through, useAsked } from '../asked.ts';
import { resetAt } from '../early.ts';
import { useEntering } from '../entering.ts';
import { go, Link } from '../route.tsx';
import { Field, Form } from '../ui/Form.tsx';
import { DspChip, Solo } from '../ui/Solo.tsx';
import { Unreachable } from '../ui/Unreachable.tsx';

/** Where a reset link leads: a new password, for whoever a manager made it for. */
export default function Reset({ token }: { token: string }) {
  const path = resetAt(token);
  const { answer, failed, again } = useAsked<{ username: string; code: string; name: string }>(
    path,
    60_000,
  );
  const enterBy = useEntering();
  if (failed === 'no_reset') return <Ended />;
  if (!answer) return failed ? <Unreachable again={again} /> : <Solo />;
  return (
    <Solo>
      <DspChip dsp={answer} big />
      <h1>New password</h1>
      <Form
        action="Save"
        send={async ({ password = '' }) => {
          const { code, username } = answer;
          await through(path, enterBy(path, { password }, { code, username, password }));
          return () => go('/', { instead: true });
        }}
      >
        <Field
          label="Username"
          name="username"
          value={answer.username}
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

const Ended = () => (
  <Solo>
    <h1>This link has ended</h1>
    <p className="dim">Ask a manager at your DSP for a new one.</p>
    <Link className="btn" to="/">
      OK
    </Link>
  </Solo>
);
