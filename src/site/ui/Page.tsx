import { ExternalLink, Gamepad2, Trophy, User, Users, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { isFramed } from '../frame.ts';
import { Link } from '../route.tsx';
import { useToday } from '../session.ts';
import { Logo } from './Logo.tsx';
import './page.css';

/** A place the bar leads to. */
export interface Place {
  to: string;
  name: string;
  icon: LucideIcon;
  /** How many things wait there. */
  waiting?: number;
}

/** The bar at the top of every page, which holds a phone's tabs at its foot. In a dashboard, which has
 * a name of its own, it has none. */
export const Bar = ({
  name,
  home,
  beside,
  children,
}: {
  name: string;
  home: string;
  beside?: ReactNode;
  children: ReactNode;
}) => (
  <header className="bar">
    {!isFramed && (
      <Link className="mark" to={home}>
        <Logo />
        <span>{name}</span>
      </Link>
    )}
    <nav>{children}</nav>
    {beside}
  </header>
);

/** Leads a member of a linked DSP back to their dashboard, unless they are in it. */
export function Dashboard({ className }: { className: string }) {
  const { home } = useToday().me;
  if (!home || isFramed) return null;
  return (
    <a className={className} href={home}>
      <ExternalLink size={17} />
      Dashboard
    </a>
  );
}

export const Tab = ({ icon: Icon, name, waiting }: Omit<Place, 'to'>) => (
  <>
    <Icon size={20} />
    <span>{name}</span>
    {!!waiting && <em>{waiting}</em>}
  </>
);

const PLACES: Place[] = [
  { to: '/', name: 'Play', icon: Gamepad2 },
  { to: '/leaderboards', name: 'Leaderboards', icon: Trophy },
  { to: '/players', name: 'Players', icon: Users },
  { to: '/profile', name: 'Profile', icon: User },
];

/** A page for whoever is signed in. `at` is which of the bar's places it is. */
export function Page({
  at,
  className,
  children,
}: {
  at: string;
  className?: string;
  children: ReactNode;
}) {
  const { me } = useToday();
  const places = PLACES.filter(({ to }) => to !== '/players' || me.role !== 'player');
  return (
    <div className="app">
      <Bar name="Dispatch Games" home="/" beside={<Dashboard className="leave" />}>
        {places.map(({ to, ...place }) => (
          <Link key={to} to={to} aria-current={to === at ? 'page' : undefined}>
            <Tab {...place} />
          </Link>
        ))}
      </Bar>
      <main className={className}>{children}</main>
    </div>
  );
}
