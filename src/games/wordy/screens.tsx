import type { Screens } from '../screens.ts';
import { share } from './board.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { Play } from './Play.tsx';
import { Review } from './Review.tsx';
import type { WordyBoard } from './server.ts';
import './wordy.css';

export const screens: Screens<WordyBoard> = { Play, Review, HowToPlay, share, contrasts: true };
