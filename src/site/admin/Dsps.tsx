import { Pencil, Users, X, Check } from 'lucide-react';
import { useState } from 'react';
import type { AdminDsp, Mate, Overview, Unlinked } from '../../api.ts';
import { amend } from '../answers.ts';
import { ask } from '../ask.ts';
import { showAs, useAsked } from '../asked.ts';
import { many } from '../say.ts';
import { Field, Form } from '../ui/Form.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { Retry } from '../ui/Unreachable.tsx';
import { NewUsername, ResetLink } from './Player.tsx';

export interface Looked {
  all: Overview;
  /** Reads all of it again. */
  again: () => void;
}

/** The DSPs with something to answer: whether they are one, or may be called something else. */
export const waitingOf = ({ dsps }: Overview) =>
  dsps.filter(({ waiting, wanted }) => waiting || wanted);

const withDsp =
  (id: number, changes: Partial<AdminDsp>) =>
  ({ dsps, ...rest }: Overview): Overview => ({
    ...rest,
    dsps: dsps.map((each) => (each.id === id ? { ...each, ...changes } : each)),
  });

export function Dsps({ all, again }: Looked) {
  const [open, setOpen] = useState<AdminDsp>();
  const answer = (dsp: AdminDsp, changes: Partial<AdminDsp>, what: string, sent: object) => {
    void showAs('/admin', withDsp(dsp.id, changes), () =>
      ask(`/admin/dsps/${dsp.id}/${what}`, sent),
    );
  };
  /** Links one on Dispatch to the one that has its short code, or gives it that. */
  const link = ({ id, code }: Unlinked, linked: boolean) => {
    void showAs(
      '/admin',
      ({ unlinked, dsps, ...rest }: Overview): Overview => ({
        ...rest,
        unlinked: unlinked.filter((each) => each.id !== id),
        dsps: linked
          ? dsps.map((each) =>
              each.code === code ? { ...each, linked, verified: true, waiting: false } : each,
            )
          : dsps,
      }),
      () => ask(`/admin/dispatch/${id}`, { link: linked, seen: code }),
    );
  };
  const waiting = waitingOf(all);
  return (
    <>
      {all.unlinked.length > 0 && (
        <>
          <h2>To link</h2>
          <ul className="list">
            {all.unlinked.map((dsp) => (
              <li key={dsp.id}>
                <b className="code-box">{dsp.code}</b>
                <span className="who">
                  <strong>{dsp.name}</strong>
                </span>
                <span className="fact strong">{dsp.station}</span>
                <span className="acts">
                  {!dsp.linked && (
                    <button
                      type="button"
                      className="btn slim"
                      onClick={({ detail }) => detail < 2 && link(dsp, true)}
                    >
                      Link
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn second slim"
                    onClick={({ detail }) => detail < 2 && link(dsp, false)}
                  >
                    {dsp.linked ? 'Use code' : 'Make new'}
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      {waiting.length > 0 && (
        <>
          <h2>To verify</h2>
          <ul className="list">
            {waiting.map((dsp) => (
              <li key={dsp.id}>
                <b className="code-box">{dsp.code}</b>
                <span className="who">
                  <strong>{dsp.name}</strong>
                  {dsp.wanted ? (
                    <small>
                      Change to {dsp.wanted.code}, {dsp.wanted.name}, {dsp.wanted.station}
                    </small>
                  ) : (
                    dsp.email && <small>{dsp.email}</small>
                  )}
                </span>
                <span className="fact strong">{dsp.station}</span>
                <span className="fact">{many(dsp.players, 'player')}</span>
                <span className="acts">
                  {[true, false].map((yes) => (
                    <button
                      key={String(yes)}
                      type="button"
                      className={yes ? 'btn slim' : 'btn second slim'}
                      onClick={({ detail }) =>
                        // The second click of a double one is on the DSP that came up in its place.
                        detail < 2 &&
                        (dsp.wanted
                          ? answer(dsp, { wanted: null, ...(yes && dsp.wanted) }, 'wanted', {
                              approved: yes,
                              seen: dsp.wanted,
                            })
                          : answer(dsp, { waiting: false, verified: yes }, 'verified', {
                              verified: yes,
                              seen: dsp,
                            }))
                      }
                    >
                      {yes ? (dsp.wanted ? 'Approve' : 'Verify') : 'Decline'}
                    </button>
                  ))}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h2>All DSPs</h2>
      <ul className="list">
        {all.dsps.map((dsp) => (
          <li key={dsp.id}>
            <b className="code-box">{dsp.code}</b>
            <span className="who">
              <strong>{dsp.name}</strong>
              {dsp.email && <small>{dsp.email}</small>}
            </span>
            <span className="fact strong">{dsp.station}</span>
            <span className="fact">{many(dsp.players, 'player')}</span>
            {dsp.linked ? (
              <span className="tag ours">Dispatch</span>
            ) : (
              <span className={dsp.verified ? 'tag ok' : 'tag'}>
                {dsp.verified ? 'Verified' : 'Not verified'}
              </span>
            )}
            <button type="button" className="btn second slim" onClick={() => setOpen(dsp)}>
              Manage
            </button>
          </li>
        ))}
      </ul>
      {open && (
        <ManageDsp
          dsp={open}
          close={() => setOpen(undefined)}
          again={again}
          verify={(verified) => {
            answer(open, { verified, waiting: false, wanted: null }, 'verified', {
              verified,
              seen: open,
            });
            setOpen(undefined);
          }}
        />
      )}
    </>
  );
}

function ManageDsp({
  dsp,
  close,
  again,
  verify,
}: {
  dsp: AdminDsp;
  close: () => void;
  again: () => void;
  verify: (verified: boolean) => void;
}) {
  const [doing, setDoing] = useState<'players' | 'code'>();
  if (doing === 'players') return <PlayersOf dsp={dsp} close={close} />;
  if (doing === 'code')
    return (
      <Sheet title="Change short code" close={close}>
        <Form
          action="Save"
          send={async (said) => {
            await ask(`/admin/dsps/${dsp.id}/code`, said);
            amend('/admin', withDsp(dsp.id, { code: said.code!.trim().toUpperCase() }));
            again();
            close();
          }}
        >
          <Field
            label="Short code"
            name="code"
            defaultValue={dsp.code}
            maxLength={16}
            className="upper"
            autoCapitalize="characters"
          />
        </Form>
      </Sheet>
    );
  return (
    <Sheet title={dsp.name} close={close}>
      <div className="menu">
        <button type="button" onClick={() => setDoing('players')}>
          <Users size={20} />
          Players
        </button>
        {!dsp.linked && (
          <button type="button" onClick={() => setDoing('code')}>
            <Pencil size={20} />
            Change short code
          </button>
        )}
        {dsp.verified ? (
          <button type="button" className="danger" onClick={() => verify(false)}>
            <X size={20} />
            Unverify
          </button>
        ) : (
          <button type="button" onClick={() => verify(true)}>
            <Check size={20} />
            Verify
          </button>
        )}
      </div>
    </Sheet>
  );
}

/** Everyone at a DSP, to change a username or let someone set a password. */
function PlayersOf({ dsp, close }: { dsp: AdminDsp; close: () => void }) {
  const path = `/admin/dsps/${dsp.id}/players`;
  const { answer, failed, again } = useAsked<{ players: Mate[] }>(path);
  const [doing, setDoing] = useState<{ mate: Mate; what: 'username' | 'reset' }>();
  if (doing?.what === 'reset')
    return <ResetLink id={doing.mate.id} username={doing.mate.username} close={close} />;
  if (doing)
    return (
      <NewUsername
        id={doing.mate.id}
        username={doing.mate.username}
        close={() => setDoing(undefined)}
        done={(username) => {
          amend(path, ({ players }: { players: Mate[] }) => ({
            players: players.map((each) =>
              each.id === doing.mate.id ? { ...each, username } : each,
            ),
          }));
          again();
        }}
      />
    );
  return (
    <Sheet title={dsp.name} close={close}>
      {failed && <Retry again={again} />}
      <ul className="list mates">
        {answer?.players.map((mate) => (
          <li key={mate.id}>
            <span className="who">
              <strong>{mate.username}</strong>
              <small>{`${mate.first} ${mate.last}`.trim()}</small>
            </span>
            <button
              type="button"
              className="link"
              onClick={() => setDoing({ mate, what: 'username' })}
            >
              Rename
            </button>
            <button
              type="button"
              className="link"
              onClick={() => setDoing({ mate, what: 'reset' })}
            >
              Reset
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
