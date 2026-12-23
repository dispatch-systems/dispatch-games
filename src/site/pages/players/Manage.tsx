import { Crown, KeyRound, Pencil, Shield, UserX } from 'lucide-react';
import { useState } from 'react';
import type { Mate, Players } from '../../../api.ts';
import { amend } from '../../answers.ts';
import { isRefused, Refusal } from '../../ask.ts';
import { changeAt, showAs } from '../../asked.ts';
import { askAs, change, reload, useToday } from '../../session.ts';
import { Field, Form } from '../../ui/Form.tsx';
import { Share } from '../../ui/Invite.tsx';
import { Sheet } from '../../ui/Sheet.tsx';

/** What an owner or a manager may do about someone. */
export function Manage({ mate, close }: { mate: Mate; close: () => void }) {
  const { me } = useToday();
  const [doing, setDoing] = useState<'reset' | 'username' | 'owner' | 'remove'>();
  const [link, setLink] = useState('');
  const [unmade, setUnmade] = useState(false);
  const { id, username } = mate;
  const ask = (what: string, sent: object = {}) =>
    changeAt('/players', askAs(`/players/${id}/${what}`, sent));
  const reset = async () => {
    const { token } = (await ask('reset')) as { token: string };
    setLink(`${location.origin}/r/${token}`);
  };

  /** Shows someone as they now are, or without them. */
  const show = (changes: Partial<Mate> | null, others?: Partial<Mate>) => {
    amend('/players', ({ players, ...rest }: Players) => ({
      ...rest,
      players: players.flatMap((each) => {
        if (each.id !== id) return [others && each.id === me.id ? { ...each, ...others } : each];
        return changes ? [{ ...each, ...changes }] : [];
      }),
    }));
    close();
  };

  if (doing === 'reset')
    return (
      <Sheet title={`Reset ${username}`} close={close}>
        {link ? (
          <Share link={link} />
        ) : unmade ? (
          <Form action="Try again" send={reset} />
        ) : (
          <div className="share" />
        )}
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
            await ask('owner', said).catch((failure: unknown) => {
              // Its answer lost, they may be the owner now.
              if (!(failure instanceof Refusal)) reload();
              throw failure;
            });
            show({ role: 'owner' }, { role: 'manager' });
            change({ role: 'manager' });
          }}
        >
          {me.hasPassword && (
            <Field
              label="Your password"
              name="password"
              type="password"
              autoComplete="current-password"
            />
          )}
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
            await ask('remove').catch((failure: unknown) => {
              // They are gone already, as when the first answer was lost.
              if (!isRefused(failure, 'gone')) throw failure;
            });
            show(null);
          }}
        />
      </Sheet>
    );

  const role = mate.role === 'manager' ? 'player' : 'manager';
  return (
    <Sheet title={username} close={close}>
      <div className="menu">
        <button
          type="button"
          onClick={() => {
            setDoing('reset');
            reset().catch(() => setUnmade(true));
          }}
        >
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
                void showAs(
                  '/players',
                  ({ players, ...rest }: Players): Players => ({
                    ...rest,
                    players: players.map((each) => (each.id === id ? { ...each, role } : each)),
                  }),
                  () => askAs(`/players/${id}/role`, { role }),
                );
                close();
              }}
            >
              <Shield size={20} />
              Make {role}
            </button>
            {!me.dsp.linked && (
              <button type="button" onClick={() => setDoing('owner')}>
                <Crown size={20} />
                Make owner
              </button>
            )}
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
