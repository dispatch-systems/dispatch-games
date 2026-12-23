import type { ComponentProps } from 'react';

/** The key a finger is on, and the one last pressed by a finger, whose click may still come. */
let held: HTMLButtonElement | undefined;
let pressed: HTMLButtonElement | undefined;

function press() {
  pressed = held;
  held = undefined;
  pressed?.click();
}
const leave = () => (held = undefined);

/** A letter or a digit on the screen. It is pressed as the finger on it lifts, or the next comes
 * down: of two thumbs that overlap, as they do in fast typing, a phone makes no click. A finger that
 * scrolls the page presses none. */
export const Key = ({ onPress, ...given }: { onPress: () => void } & ComponentProps<'button'>) => (
  <button
    type="button"
    onPointerDown={({ button, ctrlKey, currentTarget }) => {
      press();
      pressed = undefined;
      if (!button && !ctrlKey) held = currentTarget;
    }}
    onPointerUp={press}
    onPointerLeave={leave}
    onPointerCancel={leave}
    onClick={({ detail, currentTarget }) => {
      if (detail && pressed === currentTarget) pressed = undefined;
      else onPress();
    }}
    {...given}
  />
);
