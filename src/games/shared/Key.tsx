import type { ComponentProps } from 'react';

/** A letter or a digit on the screen. It is pressed as the finger comes down: of two thumbs that
 * overlap, as they do in fast typing, a phone makes no click. */
export const Key = ({
  press,
  ...given
}: { press: () => void } & Omit<ComponentProps<'button'>, 'onClick'>) => (
  <button
    type="button"
    onPointerDown={({ button }) => button === 0 && press()}
    // By a keyboard or a screen reader, which have no finger.
    onClick={({ detail }) => detail === 0 && press()}
    {...given}
  />
);
