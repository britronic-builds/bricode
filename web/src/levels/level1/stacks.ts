// Two views of a row: one tile after the other, or stacks of tiles that act at the same time.

import { simultaneous, type Manifest, type Step } from "../../core";
import { h, replay, setChildren } from "../../ui/dom";
import { image, type Icons } from "../../ui/icons";
import type { Places } from "./places";

/** A tile of a row, with the step it stands for. */
export interface RowTile {
  element: HTMLElement;
  /** Holds the tiles that act at the same time, if this one is the first of them. */
  stack: HTMLElement;
}

export const createStack = (): HTMLElement => h("div", { class: "bc-stack" });

/** What stands in the row for these tiles: one stack for all that act at the same time. */
export function inStacks(
  tiles: readonly RowTile[],
  steps: readonly Step[],
  manifest: Manifest,
): HTMLElement[] {
  return simultaneous(steps, manifest).map((indexes) => {
    const group = indexes.map((index) => tiles[index] as RowTile);
    const { stack } = group[0] as RowTile;
    setChildren(
      stack,
      group.map(({ element }) => element),
    );
    return stack;
  });
}

/** The button that switches the view. It has the picture of the view it leads to. */
export function createViewButton(
  { places, icons, say }: { places: Places; icons: Icons; say(text: string): void },
  switched: () => void,
): HTMLElement {
  const button = h("button", { type: "button", class: "bc-tile bc-view" });
  const show = () => {
    const picture = icons.get(places.stacked ? "view-row" : "view-stacks");
    button.setAttribute("aria-label", picture.text);
    button.replaceChildren(image({ picture }));
  };
  button.addEventListener("click", () => {
    places.stacked = !places.stacked;
    say(icons.get(places.stacked ? "view-stacks" : "view-row").text);
    show();
    switched();
    replay(button, "bc-tapped");
  });
  show();
  return button;
}

/**
 * Where a dragged tile can be dropped in one row. The places are measured once: the gap moves the
 * tiles, and measuring again would make it jump back and forth.
 */
export class DropRow {
  /** `line`: as wide as the tile or its stack, as high as the line of the row it is in. */
  private readonly boxes: { tile: DOMRect; holder: DOMRect; line: DOMRect }[];

  /** `head`: what the row begins with. `tiles` and `steps`: without the dragged one. */
  constructor(
    private readonly row: HTMLElement,
    private readonly head: HTMLElement,
    private readonly tiles: readonly RowTile[],
    private readonly steps: readonly Step[],
    private readonly manifest: Manifest,
  ) {
    const holders = tiles.map((tile) => this.holderOf(tile).getBoundingClientRect());
    // Whatever is in one line has the same middle.
    const middle = ({ top, bottom }: DOMRect) => (top + bottom) / 2;
    this.boxes = tiles.map(({ element }, i) => {
      const holder = holders[i] as DOMRect;
      const inLine = holders.filter((it) => Math.abs(middle(it) - middle(holder)) < 2);
      const height = Math.max(...inLine.map((it) => it.height));
      const line = new DOMRect(holder.x, middle(holder) - height / 2, holder.width, height);
      return { tile: element.getBoundingClientRect(), holder, line };
    });
  }

  /** The position at which a tile dropped here would be. */
  indexAt(x: number, y: number): number {
    const passed = ({ left, right, top, bottom }: DOMRect) =>
      bottom < y || (top <= y && (left + right) / 2 < x);
    // Inside a stack its tiles count, everywhere else the stack as a whole.
    const isOver = ({ left, right, top, bottom }: DOMRect) =>
      left <= x && x <= right && top <= y && y <= bottom;
    return this.boxes.filter(({ tile, holder, line }) => passed(isOver(holder) ? tile : line))
      .length;
  }

  /** Shows the gap where the tile will be: in a stack if it acts together with that one. */
  showGap(gap: HTMLElement, index: number, step: Step, stacked: boolean): void {
    const [previous, next] = [this.tiles[index - 1], this.tiles[index]];
    const steps = [...this.steps.slice(0, index), step, ...this.steps.slice(index)];
    const group = stacked
      ? (simultaneous(steps, this.manifest).find((it) => it.includes(index)) ?? [])
      : [];
    const place = (at: Element, where: "beforebegin" | "afterend") => {
      const there = where === "afterend" ? at.nextElementSibling : at.previousElementSibling;
      if (there !== gap) at.insertAdjacentElement(where, gap);
    };
    if (previous && group.includes(index - 1)) place(previous.element, "afterend");
    else if (next && group.includes(index + 1)) place(next.element, "beforebegin");
    else place(previous ? this.holderOf(previous) : this.head, "afterend");
  }

  /** What stands in the row for this tile: itself, or the stack it is in. */
  private holderOf({ element }: RowTile): HTMLElement {
    return element.parentElement === this.row ? element : (element.parentElement as HTMLElement);
  }
}
