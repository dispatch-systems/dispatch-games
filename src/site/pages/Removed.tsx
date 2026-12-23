import { useState } from 'react';
import type { Player } from '../../api.ts';
import { signOut } from '../session.ts';
import { DeleteAccount } from '../ui/DeleteAccount.tsx';
import { Form } from '../ui/Form.tsx';
import { Solo } from '../ui/Solo.tsx';

/** For someone whose DSP removed them: an invite moves them to another, and until then there is
 * nothing for them to play. */
export function Removed({ me }: { me: Player }) {
  const [deleting, setDeleting] = useState(false);
  return (
    <Solo>
      <h1>You’re no longer at {me.dsp.name}</h1>
      <p className="dim">Open your new DSP’s invite link to keep playing.</p>
      <Form action="Sign out" send={signOut} />
      <button type="button" className="link danger" onClick={() => setDeleting(true)}>
        Delete account
      </button>
      {deleting && <DeleteAccount close={() => setDeleting(false)} />}
    </Solo>
  );
}
