// Finds the arrangement of the cards with the largest tiles that needs no scrolling. The browser
// does the layout; this only tries out sizes and how many lines the controls of a card take.

import { SMALLEST_TILE, tileSizes } from "../../ui/fit";

const LARGEST_TILE = 104;
/** Tiles in one line of a control, for example of nine colours. */
const PER_LINE = 6;
/** Direction, slider and speeds stay together, one below the other. */
const MOTOR_LINES = 3;

/** A card of level 0. */
export interface Arrangeable {
  element: HTMLElement;
  /** The grid with the controls. */
  grid: HTMLElement;
}

/** One way to lay out the cards. */
interface Shape {
  /** Lines of the cards without a motor, and of those with one. */
  lines: number;
  motorLines: number;
  /** Cards with nothing but one row of tiles: picture above, tiles in two lines. */
  narrow: boolean;
}

/** `space` scrolls if it has to, `level` holds the cards. */
export function arrange(space: HTMLElement, level: HTMLElement, cards: readonly Arrangeable[]) {
  const infos = cards.map(({ element, grid }) => {
    const parts = [...grid.children].flatMap((it) =>
      (it as HTMLElement).dataset.control === "custom" ? [...it.children] : [it],
    );
    const hasMotor = grid.querySelector('[data-control="motor"]') !== null;
    const only = parts.length === 1 && parts[0]?.classList.contains("bc-row") ? parts[0] : null;
    const tiles = only?.children.length ?? 0;
    return {
      element,
      hasMotor,
      most: parts.length + (hasMotor ? MOTOR_LINES - 1 : 0),
      /** Tiles of a card that can be narrow, otherwise 0. */
      tiles: tiles >= 4 ? tiles : 0,
    };
  });

  const setTile = (tile: number) => level.style.setProperty("--tile", `${tile}px`);
  const setShape = ({ lines, motorLines, narrow }: Shape) => {
    for (const { element, hasMotor, most, tiles } of infos) {
      const isNarrow = narrow && tiles > 0;
      element.classList.toggle("bc-narrow", isNarrow);
      element.style.setProperty("--lines", `${Math.min(hasMotor ? motorLines : lines, most)}`);
      element.style.setProperty("--per-line", `${isNarrow ? Math.ceil(tiles / 2) : PER_LINE}`);
    }
  };
  const isWide = () => space.scrollWidth > space.clientWidth;
  const fits = () => !isWide() && space.scrollHeight <= space.clientHeight;

  const range = (from: number, withMotor: boolean) => {
    const to = Math.max(
      from,
      ...infos.filter((it) => it.hasMotor === withMotor).map(({ most }) => most),
    );
    return Array.from({ length: to - from + 1 }, (_, i) => from + i);
  };
  const narrows = infos.some(({ tiles }) => tiles > 0) ? [true, false] : [false];
  const shapes: Shape[] = range(1, false).flatMap((lines) =>
    range(MOTOR_LINES, true).flatMap((motorLines) =>
      narrows.map((narrow) => ({ lines, motorLines, narrow })),
    ),
  );

  level.classList.remove("bc-stacked");
  const sizes = tileSizes(LARGEST_TILE).reverse();
  let best: Shape | undefined;
  /** Index of the size to beat: a shape that is no better than the best one costs one try. */
  let next = 0;
  let least: { shape: Shape; height: number } | undefined;
  for (const shape of shapes) {
    setShape(shape);
    setTile(sizes[next] ?? LARGEST_TILE);
    while (next < sizes.length && fits()) {
      best = shape;
      next++;
      setTile(sizes[next] ?? LARGEST_TILE);
    }
    if (next === sizes.length) break;
    if (best || isWide()) continue;
    // Maybe too much for one screen: then scroll as little as possible.
    const height = space.scrollHeight;
    if (!least || height < least.height) least = { shape, height };
  }
  setTile(sizes[Math.max(next - 1, 0)] ?? SMALLEST_TILE);
  const chosen = best ?? least?.shape;
  // Narrower than a row of tiles: everything wraps.
  level.classList.toggle("bc-stacked", !chosen);
  setShape(chosen ?? { lines: 1, motorLines: MOTOR_LINES, narrow: false });
}
