/** Moves the tiles of a group just found into the next row and the others after them, as the
 * board has them next. Answers how to put them back, once it does. */
export async function gather(grid: HTMLElement, found: number[]) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  const tiles = [...grid.querySelectorAll('button')];
  const places = tiles.map(({ offsetLeft, offsetTop }) => ({ x: offsetLeft, y: offsetTop }));
  let [first, rest] = [0, found.length];
  const moves = tiles.map((tile, i) => {
    const from = places[i]!;
    const to = places[found.includes(Number(tile.dataset.tile)) ? first++ : rest++]!;
    return tile.animate(
      { translate: `${to.x - from.x}px ${to.y - from.y}px` },
      { duration: 320, easing: 'ease-in-out', fill: 'forwards' },
    );
  });
  await Promise.allSettled(moves.map(({ finished }) => finished));
  return () => moves.forEach((move) => move.cancel());
}
