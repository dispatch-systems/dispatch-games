import { useState } from 'react';
import type { Player } from '../../api.ts';
import { forget } from '../answers.ts';
import { many, nth } from '../say.ts';
import { askAs, change, reload, signOut, useToday } from '../session.ts';
import { DeleteAccount } from '../ui/DeleteAccount.tsx';
import { Field, Form, Names } from '../ui/Form.tsx';
import { Page } from '../ui/Page.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { DspChip } from '../ui/Solo.tsx';
import './profile.css';

/** What a player is called, and their part in their DSP. */
export default function Profile() {
  const { me, games, team } = useToday();
  const [open, setOpen] = useState<'password' | 'delete'>();
  const close = () => setOpen(undefined);
  const rank = team.find((row) => row.me)?.rank;
  const best = Math.max(0, ...Object.values(games).map(({ record }) => record.bestStreak));
  return (
    <Page at="/profile" className="profile">
      <h1>Profile</h1>
      <div>
        <section className="panel">
          <h2>{me.username}</h2>
          <Form
            action="Save"
            done="Saved"
            send={async ({ username = '', first = '', last = '' }) => {
              const called = { username: username.trim(), first: first.trim(), last: last.trim() };
              await askAs('/me', called);
              change(called satisfies Partial<Player>);
              // The boards have the name they had.
              forget('/boards');
              reload();
            }}
          >
            <Field
              label="Username"
              name="username"
              defaultValue={me.username}
              maxLength={16}
              autoComplete="username"
            />
            <Names first={me.first} last={me.last} />
          </Form>
          <button type="button" className="btn second" onClick={() => setOpen('password')}>
            Change password
          </button>
        </section>
        <section className="panel">
          <h2>My DSP</h2>
          <DspChip dsp={me.dsp} />
          <dl className="facts-list">
            <div>
              <dt>Overall today</dt>
              <dd>{rank ? nth(rank) : '–'}</dd>
            </div>
            <div>
              <dt>Best streak</dt>
              <dd>{many(best, 'day')}</dd>
            </div>
          </dl>
          <Form action="Sign out" second send={signOut} />
          {me.role !== 'owner' && (
            <button type="button" className="link danger" onClick={() => setOpen('delete')}>
              Delete account
            </button>
          )}
        </section>
      </div>
      {open === 'password' && <ChangePassword close={close} />}
      {open === 'delete' && <DeleteAccount close={close} />}
    </Page>
  );
}

const ChangePassword = ({ close }: { close: () => void }) => (
  <Sheet title="Change password" close={close}>
    <Form
      action="Save"
      send={async (said) => {
        await askAs('/me/password', said);
        close();
      }}
    >
      <Field
        label="Current password"
        name="password"
        type="password"
        autoComplete="current-password"
      />
      <Field label="New password" name="next" type="password" autoComplete="new-password" />
    </Form>
  </Sheet>
);
