import type { Screens } from '../screens.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { Play } from './Play.tsx';
import { Review } from './Review.tsx';
import type { SliceBoard } from './server.ts';
import { share } from './share.ts';
import './slice.css';

export const screens: Screens<SliceBoard> = { Play, Review, HowToPlay, share };
