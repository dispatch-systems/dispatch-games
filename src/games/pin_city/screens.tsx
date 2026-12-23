import type { Screens } from '../screens.ts';
import { HowToPlay } from './HowToPlay.tsx';
import { Play } from './Play.tsx';
import { Review } from './Review.tsx';
import type { PinCityBoard } from './server.ts';
import { share } from './share.ts';
import './pin-city.css';

export const screens: Screens<PinCityBoard> = { Play, Review, HowToPlay, share };
