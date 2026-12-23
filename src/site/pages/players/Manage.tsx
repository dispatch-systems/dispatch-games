import { Crown, KeyRound, Pencil, Shield, UserX } from 'lucide-react';
import { useState } from 'react';
import type { Mate, Players } from '../../../api.ts';
import { lastAnswer, tell } from '../../answers.ts';
import { showAs } from '../../asked.ts';
import { askAs, change, useToday } from '../../session.ts';
import { Field, Form } from '../../ui/Form.tsx';
import { Share } from '../../ui/Invite.tsx';
import { Sheet } from '../../ui/Sheet.tsx';

/** What an owner or a manager may do about someone. */
export function Manage({ mate, close }: { mate: Mate; close: () => void }) {
  const { me } = useToday();
  const [doing, setDoing] = useState<'reset' | 'username' | 'owner' | 'remove'>();
  const [link, setLink] = useState('');
  const { id, username } = mate;
  const ask = (what: string, sent: object = {}) => askAs(`/players/${id}/${what}`, sent);
  const reset = async () => {
    const { token } = (await ask('reset')) as { token: string };
    setLink(`${location.origin}/r/${token}`);
  };

  /** Everyone with someone as they now are, or without them. */
  const having = (changes: Partial<Mate> | null, others?: Partial<Mate>): Players => {
    const everyone = lastAnswer('/players')!.answer as Players;
    const players = everyone.players.flatMap((each) => {
      if (each.id !== id) return [others && each.id === me.id ? { ...each, ...others } : each];
      return changes ? [{ ...each, ...changes }] : [];
    });
    return { ...everyone, players };
  };
  const show = (...now: Parameters<typeof having>) => {
    tell('/players', having(...now));
    close();
  };

  if (link)
    return (
      <Sheet title={`Reset ${username}`} close={close}>
        <Share link={link} />
      </Sheet>
    );
  if (doing === 'reset')
    return (
      <Sheet title={`Reset ${username}`} close={close}>
        <Form action="Try again" send={reset} />
      </Sheet>
    );
  if (doing === 'username')
    return (
      <Sheet title="Change username" close={close}>
        <Form
          action="Save"
          send={async (said) => {
            await ask('username', said);
            show({ username: said.username!.trim() });
          }}
        >
          <Field label="Username" name="username" defaultValue={username} maxLength={16} />
        </Form>
      </Sheet>
    );
  if (doing === 'owner')
    return (
      <Sheet title={`Make ${username} the owner?`} close={close}>
        <p className="dim">You become a manager.</p>
        <Form
          action="Make owner"
          send={async (said) => {
            await ask('owner', said);
            show({ role: 'owner' }, { role: 'manager' });
            change({ role: 'manager' });
          }}
        >
          <Field
            label="Your password"
            name="password"
            type="password"
            autoComplete="current-password"
          />
        </Form>
      </Sheet>
    );
  if (doing === 'remove')
    return (
      <Sheet title={`Remove ${username}?`} close={close}>
        <Form
          action={`Remove from ${me.dsp.code}`}
          danger
          send={async () => {
            await ask('remove');
            show(null);
          }}
        />
      </Sheet>
    );

  const role = mate.role === 'manager' ? 'player' : 'manager';
  return (
    <Sheet title={username} close={close}>
      <div className="menu">
        <button type="button" onClick={() => void reset().catch(() => setDoing('reset'))}>
          <KeyRound size={20} />
          Reset password
        </button>
        <button type="button" onClick={() => setDoing('username')}>
          <Pencil size={20} />
          Change username
        </button>
        {me.role === 'owner' && (
          <>
            <button
              type="button"
              onClick={() => {
                showAs('/players', having({ role }), () => ask('role', { role }));
                close();
              }}
            >
              <Shield size={20} />
              Make {role}
            </button>
            <button type="button" onClick={() => setDoing('owner')}>
              <Crown size={20} />
              Make owner
            </button>
          </>
        )}
        <button type="button" className="danger" onClick={() => setDoing('remove')}>
          <UserX size={20} />
          Remove from {me.dsp.code}
        </button>
      </div>
    </Sheet>
  );
}
