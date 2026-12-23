import type { AnytimeScreens } from '../screens.ts';
import type { Drops } from './game.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { Play } from './Play.tsx';
import { Review } from './Review.tsx';
import { share } from './share.ts';
import './stack-up.css';

export const screens: AnytimeScreens<Drops> = { Play, Review, HowToPlay, share };
