// Whoever drives by hand takes over from a running program.

import type { ImmediateAction } from "../core";
import type { Runtime } from "../runtime";

/** How long reports of the program that was ended may still arrive. */
const SETTLE_MS = 300;

/** Lets a hand take over from a running program. */
export interface Takeover {
  /** Ending the program stops the motors just now. That must not count as a stop by someone. */
  readonly active: boolean;
  /**
   * Ends the running program, then does the action: if the program went on, its next step would
   * overrule the hand at once. Rejects if the device could not do it.
   *
   * `sending` is called right before the action is sent; what it returns is called if the action
   * did not work.
   */
  perform(action: ImmediateAction, sending?: () => () => void): Promise<void>;
  destroy(): void;
}

export function createTakeover(runtime: Runtime): Takeover {
  let active = false;
  let settling: ReturnType<typeof setTimeout> | undefined;
  let stops = 0;
  const end = runtime.on("stop", () => stops++);
  return {
    get active() {
      return active;
    },
    async perform(action, sending) {
      const before = stops;
      try {
        if (runtime.run.state === "running" && !active) {
          active = true;
          clearTimeout(settling);
          await runtime.request({ t: "program.stop" });
        }
        // The stop button was faster.
        if (stops !== before) return;
        const undo = sending?.();
        await runtime.perform(action).catch((error: unknown) => {
          undo?.();
          throw error;
        });
      } finally {
        if (active) {
          clearTimeout(settling);
          settling = setTimeout(() => (active = false), SETTLE_MS);
        }
      }
    },
    destroy() {
      end();
      clearTimeout(settling);
    },
  };
}
