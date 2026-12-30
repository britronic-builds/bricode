import type { Run } from "../../core";
import { h, replay } from "../../ui/dom";
import { image, type Icons } from "../../ui/icons";
import { programOf, type Places } from "./places";
import { PLACES } from "./storage";

/** Two taps within this time are meant as one. */
const DOUBLE_TAP_MS = 600;

/** The buttons for the six places, and the one that clears the chosen place. */
export interface PlaceBar {
  places: readonly HTMLElement[];
  clear: HTMLElement;
  /** Shows which place is chosen and which ones are filled or not saved yet. */
  show(options?: { canClear?: boolean }): void;
  /** Shows which stored program runs. */
  showRun(run: Run): void;
}

/** `before` is called before another program comes onto the screen. */
export function createPlaceBar(
  { places, icons, say }: { places: Places; icons: Icons; say(text: string): void },
  before: () => void,
): PlaceBar {
  const tiles = PLACES.map((place) => {
    const picture = icons.get(`count-${place}`);
    const tile = h(
      "button",
      { type: "button", class: "bc-tile bc-place", "aria-label": picture.text },
      image({ picture }),
    );
    tile.addEventListener("click", () => {
      say(picture.text);
      replay(tile, "bc-tapped");
      before();
      places.choose(place);
    });
    return tile;
  });

  // Clears the whole place, and is the way back as long as nothing new is in it.
  const clear = h("button", { type: "button", class: "bc-tile bc-clear" });
  let clearedAt = -Infinity;
  clear.addEventListener("click", ({ timeStamp }) => {
    // A second tap by accident would undo the first.
    if (timeStamp - clearedAt < DOUBLE_TAP_MS) return;
    clearedAt = timeStamp;
    say(icons.get(places.canRestore ? "undo" : "clear").text);
    before();
    if (places.canRestore) places.restore();
    else places.clear();
  });

  return {
    places: tiles,
    clear,
    show({ canClear = true } = {}) {
      PLACES.forEach((place, i) => {
        const tile = tiles[i];
        tile?.setAttribute("aria-pressed", String(place === places.place));
        tile?.classList.toggle("bc-filled", places.isFilled(place));
        tile?.classList.toggle("bc-unsaved", places.isUnsaved(place));
      });
      const { canRestore } = places;
      clear.hidden = !canClear || (places.isClear && !canRestore);
      const picture = icons.get(canRestore ? "undo" : "clear");
      if (clear.getAttribute("aria-label") === picture.text) return;
      clear.setAttribute("aria-label", picture.text);
      clear.replaceChildren(image({ picture }));
    },
    showRun({ state, program }) {
      PLACES.forEach((place, i) =>
        tiles[i]?.classList.toggle(
          "bc-running",
          state === "running" && program === programOf(place),
        ),
      );
    },
  };
}
