import { SHAPES } from './board.ts';
import type { CategoriesBoard } from './server.ts';

/** A group in its color, with its four words. */
export const Band = ({
  group: { title, level, solved },
  words,
  contrast,
  fresh,
}: {
  group: Pick<CategoriesBoard['groups'][number], 'title' | 'level' | 'solved'>;
  words: string[];
  contrast: boolean;
  /** How many come in before it, where it has just been found. */
  fresh?: number;
}) => (
  <div
    className={['band', !solved && 'missed', fresh !== undefined && 'fresh']
      .filter(Boolean)
      .join(' ')}
    data-level={level}
    style={{ '--after': fresh ?? 0 }}
  >
    {contrast && <i aria-hidden="true">{SHAPES[level]}</i>}
    <b>{title}</b>
    <span>{words.join(' · ')}</span>
  </div>
);
