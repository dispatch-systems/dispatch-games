import { Check, Circle, Minus } from 'lucide-react';
import type { Ref } from 'react';
import type { Mark } from './rules.ts';

const SIGNS = { right: Check, elsewhere: Circle, absent: Minus };

/** A mark by its shape, for whoever can't go by its color. */
export function Sign({ mark }: { mark?: Mark }) {
  const Icon = mark && SIGNS[mark];
  return Icon ? <Icon className="sign" aria-hidden="true" strokeWidth={3} /> : null;
}

const MEANS: Record<Mark, string> = {
  right: 'in its place',
  elsewhere: 'elsewhere in the word',
  absent: 'not in the word',
};
/** A letter as it is read out. One not marked, of which another is, is a copy too many. */
export const said = (letter: string, mark?: Mark, best = mark) =>
  mark
    ? `${letter}, ${mark === 'absent' && best !== 'absent' ? 'one too many' : MEANS[mark]}`
    : letter;

/** A letter of a word on the board. */
export const Cell = ({
  letter = '',
  mark,
  best,
  contrast,
  ref,
}: {
  letter?: string;
  mark?: Mark;
  /** The most that is known of the letter. */
  best?: Mark;
  contrast: boolean;
  ref?: Ref<HTMLSpanElement>;
}) => (
  <span
    ref={ref}
    role="img"
    className={`cell ${mark ?? (letter && 'typed')}`}
    aria-label={letter ? said(letter, mark, best) : 'empty'}
  >
    {letter}
    {contrast && <Sign mark={mark} />}
  </span>
);
