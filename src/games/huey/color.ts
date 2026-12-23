// sRGB to CIELAB under D65, then CIE94 with the graphic arts weights.

export type Lab = readonly [light: number, a: number, b: number];

const linear = (channel: number) => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const bend = (v: number) => (v > 0.008856 ? Math.cbrt(v) : 7.787 * v + 16 / 116);

/** A color written as six hex digits. */
export function lab(hex: string): Lab {
  const rgb = parseInt(hex, 16);
  const [r, g, b] = [linear(rgb >> 16), linear((rgb >> 8) & 255), linear(rgb & 255)];
  const x = bend((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = bend(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = bend((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

/** CIE94 is asymmetric. The guess supplies the chroma used for both weights. */
export function difference(guess: Lab, target: Lab) {
  const chroma = Math.hypot(guess[1], guess[2]);
  const dc = chroma - Math.hypot(target[1], target[2]);
  const hueSquared = (guess[1] - target[1]) ** 2 + (guess[2] - target[2]) ** 2 - dc ** 2;
  return Math.sqrt(
    (guess[0] - target[0]) ** 2 +
      (dc / (1 + 0.045 * chroma)) ** 2 +
      Math.max(0, hueSquared) / (1 + 0.015 * chroma) ** 2,
  );
}

/** What a round scores: 100 less how far the guess is from the target. */
export const score = (guess: string, target: string) =>
  Math.round(Math.max(0, 100 - difference(lab(guess), lab(target))));
