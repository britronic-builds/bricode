import { h } from "../ui/dom";
import { image, type Picture } from "../ui/icons";

/** How long the locks have to be held. The ring in style.css takes the same time. */
export const HOLD_MS = 3000;

/** The two locks that open the parent area. */
export interface Gate {
  /** For the two ends of the bar. */
  locks: [HTMLElement, HTMLElement];
  setLabel(label: string): void;
  destroy(): void;
}

/**
 * The way into the parent area: two locks far apart, held at the same time. With mouse or
 * keyboard nobody can hold two, so one is enough there; small children use neither.
 */
export function createGate(picture: Picture, open: () => void): Gate {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const held = new Map<HTMLElement, "touch" | "alone">();

  const createLock = () => h("button", { type: "button", class: "bc-lock" }, image({ picture }));
  const locks: [HTMLElement, HTMLElement] = [createLock(), createLock()];

  const update = () => {
    const enough = held.size === 2 || [...held.values()].includes("alone");
    for (const lock of locks) lock.classList.toggle("bc-holding", enough && held.has(lock));
    if (!enough) {
      clearTimeout(timer);
      timer = undefined;
    } else {
      timer ??= setTimeout(() => {
        held.clear();
        update();
        open();
      }, HOLD_MS);
    }
  };
  for (const lock of locks) {
    const release = () => {
      if (held.delete(lock)) update();
    };
    lock.addEventListener("pointerdown", ({ pointerType }) => {
      held.set(lock, pointerType === "mouse" ? "alone" : "touch");
      update();
    });
    for (const type of ["pointerup", "pointercancel", "pointerleave", "keyup", "blur"]) {
      lock.addEventListener(type, release);
    }
    lock.addEventListener("keydown", ({ key }) => {
      if (key !== "Enter" && key !== " ") return;
      held.set(lock, "alone");
      update();
    });
    lock.addEventListener("contextmenu", (event) => event.preventDefault());
  }
  return {
    locks,
    setLabel: (label) => locks.forEach((lock) => lock.setAttribute("aria-label", label)),
    destroy: () => clearTimeout(timer),
  };
}
