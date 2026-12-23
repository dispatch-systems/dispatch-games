import type { Standing } from '../../api.ts';
import type { Screens } from '../screens.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { Play } from './Play.tsx';
import { Review } from './Review.tsx';
import type { VaultBoard, VaultTotals } from './server.ts';
import { share } from './share.ts';
import './vault.css';

function statistics({ totals }: Standing): [string, string | number][] {
  const { opened = 0, withoutHints = 0, best = 0, hints = 0 } = totals as Partial<VaultTotals>;
  return [
    ['Vaults opened', opened],
    ['Without hints', withoutHints],
    ['Fewest attempts', best || '–'],
    ['Hints used', hints],
  ];
}

export const screens: Screens<VaultBoard> = { Play, Review, HowToPlay, share, statistics };
