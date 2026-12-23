/** Lists long enough for a few weeks of days, for the tests and a site on one's own machine. The
 * answers here are nobody's: `game`, `item` and `data`, as the database keeps them. */
export const LISTS: string[][] = [
  ...['crane', 'slate', 'moist', 'llama', 'hello', 'nacre', 'eerie', 'pride', 'vigor', 'plumb']
    .concat(['jazzy', 'fjord', 'waltz', 'quick', 'nymph', 'glyph', 'boxer', 'vodka', 'zebra'])
    .map((word) => ['wordy', word, word]),
  ...Array.from({ length: 125 }, (_, i) => {
    const hex = [i % 5, Math.floor(i / 5) % 5, Math.floor(i / 25)].map((n) =>
      (n * 60).toString(16).padStart(2, '0'),
    );
    return ['huey', hex.join('').toUpperCase(), i % 3 ? `Shade ${i}` : `Red ${i}`];
  }),
  ...Array.from({ length: 20 }, (_, i) => {
    const words = (group: string) => [1, 2, 3, 4].map((n) => `${group}${n} ${i}`);
    const groups = ['A', 'B', 'C', 'D'].map((title) => ({ title, words: words(title) }));
    return ['categories', String(i), JSON.stringify(groups)];
  }),
  ...Array.from({ length: 60 }, (_, i) => {
    const line = `City ${i}|Ohio|${35 + (i % 10)}|${-85 - Math.floor(i / 10)}|`;
    return ['pin_city', `City ${i}`, line];
  }),
];
