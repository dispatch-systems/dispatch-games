import { Copy, Printer, Share2 } from 'lucide-react';
import { memo, useState, type ReactNode } from 'react';
import { renderSVG } from 'uqr';
import { Link } from '../route.tsx';
import './invite.css';

/** The address of a DSP's invite, for whoever may invite. */
export const inviteTo = (dsp: { code: string }, invite: string) =>
  `${location.origin}/${dsp.code.toLowerCase()}/${invite}`;

export const Qr = memo(({ of }: { of: string }) => (
  <img
    className="qr"
    src={`data:image/svg+xml,${encodeURIComponent(renderSVG(of, { border: 0 }))}`}
    alt="QR code"
  />
));

/** A link as a picture to scan, as it reads, to send and to copy. */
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
      {navigator.canShare?.({ url: link }) && (
        <button
          type="button"
          className="btn second send"
          // They may think better of it.
          onClick={() => void navigator.share({ url: link }).catch(() => undefined)}
        >
          <Share2 size={18} />
          Share
        </button>
      )}
      <div className={children ? 'pair' : undefined}>
        <button type="button" className="btn second" aria-live="polite" onClick={() => void copy()}>
          <Copy size={18} />
          {copied ? 'Copied' : 'Copy link'}
        </button>
        {children}
      </div>
    </div>
  );
}

/** A DSP's invite. A new link hasn't been copied, though the one before it was. */
export const Invite = ({ dsp, invite }: { dsp: { code: string }; invite: string }) => (
  <Share key={invite} link={inviteTo(dsp, invite)}>
    <Link className="btn second" to="/poster">
      <Printer size={18} />
      Print
    </Link>
  </Share>
);
