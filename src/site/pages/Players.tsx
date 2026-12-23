import { Check, QrCode } from 'lucide-react';
import { memo, useState } from 'react';
import type { Mate, Players as Everyone } from '../../api.ts';
import { useAsked } from '../asked.ts';
import { Elsewhere } from '../route.tsx';
import { many } from '../say.ts';
import { useToday } from '../session.ts';
import { Page } from '../ui/Page.tsx';
import { Retry } from '../ui/Unreachable.tsx';
import { EditDsp } from './players/EditDsp.tsx';
import { InviteSheet } from './players/InviteSheet.tsx';
import { Manage } from './players/Manage.tsx';
import './players.css';

export const ROLES = { owner: 'Owner', manager: 'Manager', player: '' };

/** Everyone at the DSP, for its owner and managers to look after. */
export default function Players() {
  const { me } = useToday();
  const [open, setOpen] = useState<'invite' | 'edit' | Mate>();
  const { answer, failed, again } = useAsked<Everyone>('/players');
  if (me.role === 'player') return <Elsewhere to="/" />;

  const close = () => setOpen(undefined);
  const mayManage = ({ id, role }: Mate) =>
    id !== me.id && (me.role === 'owner' || role === 'player');
  return (
    <Page at="/players" className="players">
      <div className="top">
        <div>
          <h1>{me.dsp.name}</h1>
          <p className="facts">
            <b>{me.dsp.code}</b>
            <b>{me.dsp.station}</b>
            {me.dsp.verified ? (
              <span className="tag ok">
                <Check size={15} />
                Verified
              </span>
            ) : (
              <span className="tag">Not verified</span>
            )}
            {answer?.wanted && <span className="tag">Changes waiting</span>}
          </p>
        </div>
        <div className="acts">
          <button type="button" className="btn" onClick={() => setOpen('invite')}>
            <QrCode size={18} />
            Invite
          </button>
          {me.role === 'owner' && (
            <button type="button" className="btn second" onClick={() => setOpen('edit')}>
              Edit DSP
            </button>
          )}
        </div>
      </div>
      {failed && <Retry again={again} />}
      {answer && (
        <>
          <h2>{many(answer.players.length, 'player')}</h2>
          <ul className="list">
            {answer.players.map((mate) => (
              <Line key={mate.id} mate={mate} manage={mayManage(mate) ? setOpen : undefined} />
            ))}
          </ul>
        </>
      )}
      {answer && open === 'invite' && <InviteSheet everyone={answer} close={close} />}
      {answer && open === 'edit' && <EditDsp everyone={answer} close={close} />}
      {typeof open === 'object' && <Manage mate={open} close={close} />}
    </Page>
  );
}

/** Someone at the DSP. There can be hundreds, so each is drawn again only when it changes. */
const Line = memo(({ mate, manage }: { mate: Mate; manage?: (mate: Mate) => void }) => (
  <li>
    <span className="who">
      <strong>{mate.username}</strong>
      {mate.first + mate.last && <small>{`${mate.first} ${mate.last}`.trim()}</small>}
    </span>
    <span className="fact strong">{ROLES[mate.role]}</span>
    <span className="fact joined">Joined {on(mate.joined)}</span>
    {manage ? (
      <button type="button" className="btn second slim" onClick={() => manage(mate)}>
        Manage
      </button>
    ) : (
      <i className="slim" />
    )}
  </li>
));

// Made once, as making one takes longer than all it is for.
const thisYear = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const before = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

/** A day of this year, or of another: Dec 4, or Dec 4, 2025. */
function on(time: number) {
  const day = new Date(time);
  const now = new Date();
  if (day.toDateString() === now.toDateString()) return 'today';
  return (day.getFullYear() === now.getFullYear() ? thisYear : before).format(day);
}
