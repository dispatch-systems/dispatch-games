import type { Screens } from '../screens.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { Play } from './Play.tsx';
import { Review } from './Review.tsx';
import type { HueyBoard } from './server.ts';
import { share } from './share.ts';
import './huey.css';

export const screens: Screens<HueyBoard> = { Play, Review, HowToPlay, share };
