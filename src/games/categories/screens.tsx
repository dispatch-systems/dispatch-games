import type { Standing } from '../../api.ts';
import type { Screens } from '../screens.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { Play } from './Play.tsx';
import { Review } from './Review.tsx';
import type { CategoriesBoard, CategoriesTotals } from './server.ts';
import { share } from './share.ts';
import './categories.css';

function statistics({ totals }: Standing): [string, number][] {
  const { solved = 0, perfect = 0, hardestFirst = 0 } = totals as Partial<CategoriesTotals>;
  return [
    ['Puzzles solved', solved],
    ['Perfect games', perfect],
    ['Hardest group first', hardestFirst],
  ];
}

export const screens: Screens<CategoriesBoard> = {
  Play,
  Review,
  HowToPlay,
  share,
  statistics,
  contrasts: true,
};
