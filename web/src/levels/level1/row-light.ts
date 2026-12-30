import { chainIndex, runAtOnce, stepsBetween, type Chain, type Manifest } from "../../core";
import { replay } from "../../ui/dom";

/** What the device says about one row. */
export interface RowReport {
  /** The program that is on the screen runs. */
  running: boolean;
  /** Where the row is; undefined if it does not run. */
  path: readonly number[] | undefined;
  /** Where actions failed. */
  failed: readonly (readonly number[] | undefined)[];
}

/** Lights the tile a row is at, and lets those flash that it passed since the last report. */
export class RowLight {
  /** Where the row was reported last; -1 before its first step. */
  private position: number | undefined;

  constructor(private readonly manifest: Manifest) {}

  /** The row begins now. */
  begin(): void {
    this.position = -1;
  }

  /**
   * `elements`: the tiles of the steps, and the repeat arrow. `isNews`: the device said something
   * new; otherwise the row on the screen changed.
   */
  show(
    chain: Chain,
    elements: readonly HTMLElement[],
    { running, path, failed }: RowReport,
    isNews: boolean,
  ): void {
    const { length } = chain.steps;
    const index = running ? chainIndex(chain, path) : undefined;
    const failures = failed.map((it) => chainIndex(chain, it));
    elements.forEach((element, i) => {
      element.classList.toggle("bc-active", i === index);
      element.classList.toggle("bc-failed", i < length && failures.includes(i));
    });
    if (!isNews) return;

    const { position } = this;
    // It has ended, or somebody stopped it.
    const isOver = index === undefined && (!running || position !== -1);
    if (position !== undefined) {
      const moved = index !== undefined && index !== position;
      const passed = moved ? stepsBetween(length, position, index) : [];
      // The end: the steps after the last wait are still to be shown. If there is time between
      // them, the row was stopped.
      const rest = isOver && position < length ? stepsBetween(length, position, length) : [];
      const steps = rest.flatMap((i) => chain.steps[i] ?? []);
      if (runAtOnce(steps, this.manifest)) passed.push(...rest);
      for (const i of passed) {
        const element = elements[i];
        if (element) replay(element, "bc-flash");
      }
    }
    if (index !== undefined) this.position = index;
    else if (isOver) this.position = undefined;
  }
}
