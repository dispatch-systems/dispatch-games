import { useState } from 'react';
import { askAs } from '../session.ts';
import { Field, Form } from '../ui/Form.tsx';
import { Share } from '../ui/Invite.tsx';
import { Sheet } from '../ui/Sheet.tsx';

interface One {
  id: number;
  username: string;
  close: () => void;
}

export const NewUsername = ({ id, username, close, done }: One & { done: () => void }) => (
  <Sheet title="Change username" close={close}>
    <Form
      action="Save"
      send={async (said) => {
        await askAs(`/admin/players/${id}/username`, said);
        done();
        close();
      }}
    >
      <Field label="Username" name="username" defaultValue={username} maxLength={16} />
    </Form>
  </Sheet>
);

export function ResetLink({ id, username, close }: One) {
  const [link, setLink] = useState('');
  return (
    <Sheet title={`Reset ${username}`} close={close}>
      {link ? (
        <Share link={link} />
      ) : (
        <Form
          action="Make a reset link"
          send={async () => {
            const { token } = await askAs<{ token: string }>(`/admin/players/${id}/reset`, {});
            setLink(`${location.origin}/r/${token}`);
          }}
        />
      )}
    </Sheet>
  );
}
