import type { ImmediateAction, Step } from "../../core";
import type { Runtime } from "../../runtime";

/** How long a motor runs to show what its tile does. */
export const TRY_MS = 1000;

/**
 * Does at once what a tile means. A motor stops again after a moment: a train must not drive
 * off while a child is still building.
 */
export class Tryout {
  /** Motors to stop, by role. */
  private readonly motors = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(private readonly runtime: Runtime) {}

  /** Rejects if the device could not do it. */
  async perform(step: Step): Promise<void> {
    const { runtime } = this;
    // A running program must not be disturbed by building the next one.
    if (runtime.run.state === "running" || step.op === "wait") return;
    if (!("dev" in step) || step.dev === undefined || !runtime.isOnline(step.dev)) return;
    if (step.op === "motor.run" || step.op === "motor.stop") {
      // Someone drives by hand: building goes on without a try.
      if (!this.motors.has(step.dev) && Number(runtime.values(step.dev).motor ?? 0) !== 0) return;
      clearTimeout(this.motors.get(step.dev));
      this.motors.delete(step.dev);
    }
    if (step.op === "motor.run") {
      const { dev } = step;
      this.motors.set(
        dev,
        setTimeout(() => this.stop(dev), TRY_MS),
      );
    }
    await runtime.perform(step as ImmediateAction);
  }

  /** Someone else has this motor now: it must not be stopped any more. */
  release(dev: string): void {
    clearTimeout(this.motors.get(dev));
    this.motors.delete(dev);
  }

  /** Stops the motors that are still running for a try, and says which ones. */
  finish(): string[] {
    const tried = [...this.motors.keys()];
    for (const dev of tried) this.stop(dev);
    return tried;
  }

  /** Without a try, too. */
  stop(dev: string): void {
    clearTimeout(this.motors.get(dev));
    this.motors.delete(dev);
    // Without an answer nobody knows whether the motor stands. `stop` is repeated until it does.
    this.runtime.perform({ op: "motor.stop", dev }).catch(() => this.runtime.stop());
  }
}
