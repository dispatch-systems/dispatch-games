import { Check, Flag } from 'lucide-react';
import { useState } from 'react';
import type { Given } from '../screens.ts';
import type { HueyBoard } from './server.ts';

/** Says that a color isn't what its name does. */
export function ReportColor({
  board,
  send,
  round,
}: Pick<Given<HueyBoard>, 'board' | 'send'> & { round: number }) {
  const [sent, setSent] = useState<number[]>([]);
  const reported = board.rounds[round]!.reported || sent.includes(round);
  const Icon = reported ? Check : Flag;
  const report = async () => {
    setSent([...sent, round]);
    const kept = await send('report', { round }).catch(() => undefined);
    if (!kept) setSent((before) => before.filter((each) => each !== round));
  };
  return (
    <button type="button" className="report" disabled={reported} onClick={() => void report()}>
      <Icon size={15} />
      {reported ? 'Reported' : 'Report color'}
    </button>
  );
}
