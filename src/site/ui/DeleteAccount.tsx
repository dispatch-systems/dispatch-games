import { deleteWith } from '../session.ts';
import { Field, Form } from './Form.tsx';
import { Sheet } from './Sheet.tsx';

export const DeleteAccount = ({ close }: { close: () => void }) => (
  <Sheet title="Delete account?" close={close}>
    <p className="dim">Your scores and streaks go with it.</p>
    <Form action="Delete account" danger send={(said) => deleteWith('/me/delete', said)}>
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
    </Form>
  </Sheet>
);
