import { useState } from 'react';
import type { Players } from '../../../api.ts';
import { amend } from '../../answers.ts';
import { changeAt } from '../../asked.ts';
import { askAs, change, useToday } from '../../session.ts';
import { Form } from '../../ui/Form.tsx';
import { Invite } from '../../ui/Invite.tsx';
import { Sheet } from '../../ui/Sheet.tsx';

export function InviteSheet({ everyone, close }: { everyone?: Players; close: () => void }) {
  const { me } = useToday();
  const [replacing, setReplacing] = useState(false);
  if (replacing)
    return (
      <Sheet title="Replace the link?" close={close}>
        <p className="dim">The old link and any posters stop working.</p>
        <Form
          action="Replace link"
          send={async () => {
            const { invite } = await changeAt(
              '/players',
              askAs<Pick<Players, 'invite'>>('/invite', {}),
            );
            amend('/players', (now: Players) => ({ ...now, invite }));
            change({ dsp: { ...me.dsp, invite } });
            setReplacing(false);
          }}
        />
      </Sheet>
    );
  return (
    <Sheet title="Invite" close={close}>
      <Invite dsp={me.dsp} invite={(everyone ?? me.dsp).invite!} />
      <button
        type="button"
        className="link"
        disabled={!everyone}
        onClick={() => setReplacing(true)}
      >
        Replace link
      </button>
    </Sheet>
  );
}
