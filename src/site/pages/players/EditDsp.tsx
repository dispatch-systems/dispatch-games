import { useState } from 'react';
import type { Players } from '../../../api.ts';
import { amend } from '../../answers.ts';
import { changeAt } from '../../asked.ts';
import { many } from '../../say.ts';
import { askAs, change, deleteWith, useToday } from '../../session.ts';
import { DspFields, Field, Form } from '../../ui/Form.tsx';
import { Sheet } from '../../ui/Sheet.tsx';

/** Changes what the DSP is called, or deletes it. */
export function EditDsp({ everyone, close }: { everyone?: Players; close: () => void }) {
  const { me } = useToday();
  const [deleting, setDeleting] = useState(false);
  if (deleting && everyone)
    return (
      <Sheet title={`Delete ${me.dsp.name}?`} close={close}>
        <p className="dim">
          {many(everyone.players.length, 'player')} and all their scores go with it.
        </p>
        <Form action="Delete DSP" danger send={(said) => deleteWith('/dsp/delete', said)}>
          {me.hasPassword && (
            <Field
              label="Password"
              name="password"
              type="password"
              autoComplete="current-password"
            />
          )}
        </Form>
      </Sheet>
    );
  return (
    <Sheet title="Edit DSP" close={close}>
      <Form
        action="Save"
        send={async ({ name = '', code = '', station = '' }) => {
          const { waiting } = await changeAt(
            '/players',
            askAs<{ waiting: boolean }>('/dsp', { name, code, station }),
          );
          const called = {
            name: name.trim(),
            code: code.trim().toUpperCase(),
            station: station.trim().toUpperCase(),
          };
          if (!waiting) change({ dsp: { ...me.dsp, ...called } });
          if (everyone)
            amend('/players', (now: Players) => ({ ...now, wanted: waiting ? called : null }));
          close();
        }}
      >
        <DspFields dsp={everyone?.wanted ?? me.dsp} />
      </Form>
      <button
        type="button"
        className="link danger"
        disabled={!everyone}
        onClick={() => setDeleting(true)}
      >
        Delete DSP
      </button>
    </Sheet>
  );
}
