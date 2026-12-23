import { Copy, Printer } from 'lucide-react';
import { memo, useState, type ReactNode } from 'react';
import { renderSVG } from 'uqr';
import type { Players } from '../../api.ts';
import { useAsked } from '../asked.ts';
import { Link } from '../route.tsx';
import './invite.css';

/** The address of a DSP's invite, for whoever may invite. */
export const inviteTo = (dsp: { code: string }, invite: string) =>
  `${location.origin}/${dsp.code.toLowerCase()}/${invite}`;

/** The end of the DSP's invite link, once it is known. */
export function useInvite() {
  const { answer, ...asked } = useAsked<Players>('/players', 60_000);
  return { invite: answer?.invite, ...asked };
}

export const Qr = memo(({ of }: { of: string }) => (
  <img
    className="qr"
    src={`data:image/svg+xml,${encodeURIComponent(renderSVG(of, { border: 0 }))}`}
    alt="QR code"
  />
));

/** A link as a picture to scan, as it reads, and to copy. */
export function Share({ link, children }: { link: string; children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const copy = () =>
    navigator.clipboard.writeText(link).then(
      () => setCopied(true),
      // It is there to be read.
      () => undefined,
    );
  return (
    <div className="share">
      <Qr of={link} />
      <div className="url">{link.replace(/^https?:\/\//, '')}</div>
      <div className={children ? 'pair' : undefined}>
        <button type="button" className="btn second" onClick={() => void copy()}>
          <Copy size={18} />
          {copied ? 'Copied' : 'Copy link'}
        </button>
        {children}
      </div>
    </div>
  );
}

/** A DSP's invite. */
export function Invite({ dsp, invite }: { dsp: { code: string }; invite?: string }) {
  if (!invite) return <div className="share" />;
  return (
    <Share link={inviteTo(dsp, invite)}>
      <Link className="btn second" to="/poster">
        <Printer size={18} />
        Print
      </Link>
    </Share>
  );
}
