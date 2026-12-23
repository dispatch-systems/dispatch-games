/** Does it once what was just drawn is on the screen. */
export const afterPaint = (then: () => void) => void requestAnimationFrame(() => setTimeout(then));
