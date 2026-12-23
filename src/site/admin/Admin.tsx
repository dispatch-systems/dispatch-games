import { Building2, Flag, Gamepad2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Overview } from '../../api.ts';
import { ask } from '../ask.ts';
import { useAsked } from '../asked.ts';
import { isFramed } from '../frame.ts';
import { letIn } from '../session.ts';
import { Bar, Tab } from '../ui/Page.tsx';
import { Solo } from '../ui/Solo.tsx';
import { Retry, Unreachable } from '../ui/Unreachable.tsx';
import { Dsps, waitingOf } from './Dsps.tsx';
import { Games } from './Games.tsx';
import { Reports } from './Reports.tsx';
import './admin.css';

const TABS = { DSPs: Building2, Games: Gamepad2, Reports: Flag };

/** Trades the link that was opened for a sign-in, once: it works no more than that. */
let opening: Promise<unknown> | undefined;
function open() {
  if (!opening) {
    const token = location.hash.slice(1);
    history.replaceState(null, '', location.pathname);
    opening = token ? ask('/admin/open', { token }) : Promise.resolve();
  }
  return opening;
}

/** What the platform owner looks after. */
export default function Admin() {
  const [opened, setOpened] = useState(false);
  useEffect(() => {
    // An old link does nothing where they are signed in still.
    open().then(
      () => setOpened(true),
      () => setOpened(true),
    );
  }, []);
  return opened ? <Opened /> : null;
}

function Opened() {
  const [at, setAt] = useState<keyof typeof TABS>('DSPs');
  const { answer: all, failed, again } = useAsked<Overview>('/admin');
  // A dashboard lets them in again.
  if (failed === 'not_admin' && isFramed)
    return <Unreachable again={() => void letIn().catch(again)} />;
  if (failed === 'not_admin')
    return (
      <Solo>
        <h1>Signed out</h1>
      </Solo>
    );
  if (!all) return failed ? <Unreachable again={again} /> : null;
  const waiting = {
    DSPs: waitingOf(all).length + all.unlinked.length,
    Games: 0,
    Reports: all.reports.length,
  };
  return (
    <div className="app">
      <Bar name="Games admin" home="/admin">
        {(Object.keys(TABS) as (keyof typeof TABS)[]).map((name) => (
          <button
            key={name}
            type="button"
            aria-current={name === at ? 'page' : undefined}
            onClick={() => setAt(name)}
          >
            <Tab icon={TABS[name]} name={name} waiting={waiting[name]} />
          </button>
        ))}
      </Bar>
      <main className="admin">
        <h1>{at}</h1>
        {failed && <Retry again={again} />}
        {at === 'DSPs' && <Dsps all={all} again={again} />}
        {at === 'Games' && <Games all={all} />}
        {at === 'Reports' && <Reports all={all} again={again} />}
      </main>
    </div>
  );
}
