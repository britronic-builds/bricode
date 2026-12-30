// Tapping and dragging with one finger, by pointer events. Drag and drop of the browser does
// not work with touch.

/** A finger of a child is never quite still: up to this distance it is a tap. */
const TAP_DISTANCE = 16;

export interface DragHandlers {
  tap(): void;
  /** Returns false if this tile cannot be dragged now. */
  start(): boolean;
  move(x: number, y: number): void;
  drop(x: number, y: number): void;
  /** The browser took the finger away, or the view is gone. */
  cancel(): void;
}

/** All tiles of a view share one: a second finger does nothing. */
export class Dragger {
  private current: { pointer: number; end: () => void } | undefined;

  add(tile: HTMLElement, handlers: DragHandlers): void {
    tile.addEventListener("contextmenu", (event) => event.preventDefault());
    // Keyboards and assistive technologies click without a pointer.
    tile.addEventListener("click", ({ detail }) => {
      if (detail === 0) handlers.tap();
    });
    tile.addEventListener("pointerdown", (event) => {
      if (this.current || event.button !== 0) return;
      this.follow(tile, event, handlers);
    });
  }

  /** Ends a drag as if it had not happened. */
  cancel(): void {
    this.current?.end();
  }

  private follow(tile: HTMLElement, down: PointerEvent, handlers: DragHandlers): void {
    const { pointerId, clientX: startX, clientY: startY } = down;
    const box = tile.getBoundingClientRect();
    let ghost: HTMLElement | undefined;
    let blocked = false;
    const listeners = new AbortController();
    const finish = () => {
      listeners.abort();
      ghost?.remove();
      this.current = undefined;
    };
    this.current = {
      pointer: pointerId,
      end() {
        finish();
        if (ghost) handlers.cancel();
      },
    };
    const listen = (type: "pointermove" | "pointerup" | "pointercancel", on: typeof move) =>
      window.addEventListener(
        type,
        (event) => {
          if (event.pointerId === pointerId) on(event);
        },
        { signal: listeners.signal },
      );
    const move = ({ clientX: x, clientY: y }: PointerEvent) => {
      if (blocked) return;
      if (!ghost) {
        if (Math.hypot(x - startX, y - startY) <= TAP_DISTANCE) return;
        const copy = tile.cloneNode(true) as HTMLElement;
        if (!handlers.start()) {
          blocked = true;
          return;
        }
        ghost = copy;
        ghost.className = "bc-tile bc-ghost";
        ghost.ariaHidden = "true";
        ghost.style.width = `${box.width}px`;
        ghost.style.height = `${box.height}px`;
        // Inside the editor, where its styles apply.
        (tile.closest(".bricode") ?? document.body).append(ghost);
      }
      ghost.style.left = `${x - box.width / 2}px`;
      ghost.style.top = `${y - box.height / 2}px`;
      handlers.move(x, y);
    };
    listen("pointermove", move);
    listen("pointerup", ({ clientX, clientY }) => {
      const dragged = ghost !== undefined;
      finish();
      if (dragged) handlers.drop(clientX, clientY);
      else if (!blocked) handlers.tap();
    });
    listen("pointercancel", () => this.current?.end());
  }
}
