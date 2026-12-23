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
          {me.role === 'owner' && !me.dsp.linked && (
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
              <Line
                key={mate.id}
                mate={mate}
                joined={on(mate.joined)}
                manage={mayManage(mate) ? setOpen : undefined}
              />
            ))}
          </ul>
        </>
      )}
      {open === 'invite' && <InviteSheet everyone={answer} close={close} />}
      {/* Only what a verified one is to be called may be waiting. */}
      {open === 'edit' && (answer || !me.dsp.verified) && (
        <EditDsp everyone={answer} close={close} />
      )}
      {typeof open === 'object' && <Manage mate={open} close={close} />}
    </Page>
  );
}

interface LineProps {
  mate: Mate;
  /** When, which is said otherwise on another day. */
  joined: string;
  manage?: (mate: Mate) => void;
}
/** Someone at the DSP. There can be hundreds, so each is drawn again only when it changes. */
const Line = memo(({ mate, joined, manage }: LineProps) => (
  <li>
    <span className="who">
      <strong>{mate.username}</strong>
      {mate.first + mate.last && <small>{`${mate.first} ${mate.last}`.trim()}</small>}
    </span>
    <span className="fact strong">{ROLES[mate.role]}</span>
    <span className="fact joined">Joined {joined}</span>
    {manage ? (
      <button
        type="button"
        className="btn second slim"
        aria-label={`Manage ${mate.username}`}
        onClick={() => manage(mate)}
      >
        Manage
      </button>
    ) : (
      <i className="slim" />
    )}
  </li>
));

/** A day of this year, or of another: Dec 4, or Dec 4, 2025. */
function on(time: number) {
  const day = new Date(time).toDateString();
  const today = new Date().toDateString();
  if (day === today) return 'today';
  const [, month, date, year] = day.split(' ');
  return `${month} ${Number(date)}${today.endsWith(year!) ? '' : `, ${year}`}`;
}
