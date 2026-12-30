// Sizes that make the most of the screen: as large as possible, but everything in view.

/** The smallest tile a child of five can hit safely. */
export const SMALLEST_TILE = 64;

/** Tile sizes to try, the largest first. */
export function tileSizes(largest: number): number[] {
  const sizes: number[] = [];
  for (let size = largest; size > SMALLEST_TILE; size -= 4) sizes.push(size);
  return [...sizes, SMALLEST_TILE];
}

export interface Box {
  width: number;
  height: number;
}

/** The largest tile with which `count` tiles in lines fit into the box, or the smallest one. */
export function tileFor(count: number, box: Box, gap: Box, largest: number): number {
  const fits = (size: number) => {
    const perLine = Math.floor((box.width + gap.width) / (size + gap.width));
    const lines = Math.ceil(count / Math.max(perLine, 1));
    return perLine > 0 && lines * (size + gap.height) - gap.height <= box.height;
  };
  return tileSizes(largest).find(fits) ?? SMALLEST_TILE;
}

/** Calls `changed` as soon as the element is on the page, and whenever its size changes. */
export function onResize(element: Element, changed: () => void): () => void {
  let [width, height] = [0, 0];
  const observer = new ResizeObserver(() => {
    const { clientWidth, clientHeight } = element;
    if (clientWidth === width && clientHeight === height) return;
    [width, height] = [clientWidth, clientHeight];
    if (width > 0 && height > 0) changed();
  });
  observer.observe(element);
  return () => observer.disconnect();
}
