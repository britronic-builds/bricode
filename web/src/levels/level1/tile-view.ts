// How the tiles of a program look, in a row and on the shelf.

import type { Step } from "../../core";
import { h } from "../../ui/dom";
import { tileSizes } from "../../ui/fit";
import { image, type Icons } from "../../ui/icons";
import { textOf, type Group, type Kind, type Look, type Owned, type Variant } from "./tiles";

/** Largest size of the tiles on the shelf. */
const LARGEST = 84;
/** From this size down there is less space between the tiles, and smaller values on them. */
export const TIGHT = 80;

/** A step with a number instead of a symbol, as only a recording produces it. */
export const isExact = (step: Step): boolean =>
  (step.op === "wait" && typeof step.time === "number") ||
  (step.op === "motor.run" && typeof step.speed === "number");

/** The content of a tile: big picture, small values, and the device if there are several. */
export function fillTile(
  element: HTMLElement,
  { device, owner }: Owned,
  look: Look,
  icons: Icons,
): void {
  const text = textOf(look);
  element.replaceChildren(image(look.picture));
  if (look.values.length > 0) {
    element.append(h("span", { class: "bc-values" }, ...look.values.map(image)));
  }
  if (owner) element.append(h("span", { class: "bc-who" }, image(owner)));
  // Only visible while the device is not reachable.
  if (device) {
    element.append(h("span", { class: "bc-off" }, image({ picture: icons.get("offline") })));
  }
  const name = device ? icons.device(device).text : undefined;
  element.setAttribute("aria-label", name ? `${name}: ${text}` : text);
  if (device) element.dataset.dev = device.role;
}

/** The same for a tile that stands for a step. */
export function fillStep(element: HTMLElement, kind: Kind, variant: Variant, icons: Icons): void {
  fillTile(element, kind, variant, icons);
  element.dataset.step = JSON.stringify(variant.step);
  element.classList.toggle("bc-exact", variant === kind.variants[0] && isExact(variant.step));
}

/** The shelf with one group of tiles per device. */
export function createShelf(
  groups: readonly Group[],
  createTile: (kind: Kind) => HTMLElement,
): HTMLElement {
  const several = groups.length > 2;
  return h(
    "div",
    { class: "bc-shelf" },
    ...groups.map(({ device, kinds }) => {
      const group = h("div", { class: "bc-group" }, ...kinds.map(createTile));
      if (device && several) {
        group.prepend(h("div", { class: "bc-owner" }, image(device.picture)));
      }
      return group;
    }),
  );
}

/** The shelf takes what its tiles need, but not more than `most`, unless they get too small. */
export function fitShelf(shelf: HTMLElement, most: number): void {
  for (const size of tileSizes(LARGEST)) {
    shelf.style.setProperty("--tile", `${size}px`);
    shelf.classList.toggle("bc-tight", size <= TIGHT);
    if (shelf.offsetHeight <= most) return;
  }
}
