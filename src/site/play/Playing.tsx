import { useToday } from '../session.ts';
import { Anytime } from './Anytime.tsx';
import { Play } from './Play.tsx';

/** A game's page, of either kind. */
export default function Playing({ id }: { id: string }) {
  return id in useToday().bests ? <Anytime id={id} /> : <Play id={id} />;
}
