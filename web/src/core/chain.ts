// The picture chain of level 1, one row of steps and how often it runs, and the rows of level 2.

import type { Manifest, Program, Rule, Step, Trigger } from "./types";

/** `1` is a chain without a repeat arrow. */
export type ChainCount = 1 | 2 | 3 | 4 | 5 | 6 | "forever";
export const CHAIN_COUNTS: readonly ChainCount[] = [1, 2, 3, 4, 5, 6, "forever"];

/** The steps of the row and how often they run. */
export interface Chain {
  steps: readonly Step[];
  count: ChainCount;
}

/** A row of level 2: a chain that begins with a trigger. */
export interface Row extends Chain {
  when: Trigger;
}

const START: Trigger = { type: "start" };

/** The program that rows stand for: one rule per row. `finishProgram` sets the right level. */
export function rowsProgram(rows: readonly Row[]): Program {
  const rules = rows.map(({ when, steps, count }): Rule => {
    const row = structuredClone(steps) as Step[];
    return {
      when: structuredClone(when),
      do: count === 1 ? row : [{ op: "repeat", count, do: row }],
    };
  });
  return { v: 1, level: 1, rules };
}

/** The program a chain stands for: one rule that begins with the start. */
export function chainProgram(chain: Chain): Program {
  return rowsProgram([{ when: START, ...chain }]);
}

/** The other way round; undefined if the program is more than rows. */
export function programRows({ rules }: Program): Row[] | undefined {
  const rows = rules.map(rowOf);
  return rows.every((row) => row !== undefined) ? rows : undefined;
}

/** The row for a rule, undefined if it has something that only level 3 shows. */
function rowOf({ when, mode = "restart", do: all }: Rule): Row | undefined {
  if (mode !== "restart" || when.type === "timer" || when.type === "message") return undefined;
  const isRow = (steps: readonly Step[]) => steps.every(({ op }) => op !== "repeat" && op !== "if");
  const [first] = all;
  if (all.length === 1 && first?.op === "repeat") {
    const count = CHAIN_COUNTS.find((it) => it === first.count);
    return count !== undefined && isRow(first.do) ? { when, steps: first.do, count } : undefined;
  }
  return isRow(all) ? { when, steps: all, count: 1 } : undefined;
}

/**
 * Where a path of the runtime API is in the chain: the index of a step, or `steps.length` for
 * the repeat arrow. Undefined if the path does not fit the chain.
 */
export function chainIndex(
  { steps, count }: Chain,
  path: readonly number[] | undefined,
): number | undefined {
  if (!path) return undefined;
  if (count !== 1) {
    if (path[0] !== 0) return undefined;
    if (path.length === 1) return steps.length;
  }
  const inner = count === 1 ? path : path.slice(1);
  const [index = -1] = inner;
  return inner.length === 1 && index >= 0 && index < steps.length ? index : undefined;
}

/** Whether a step can be the active one for a while: waiting, or an action that ends with an event. */
export function takesTime(step: Step | undefined, manifest: Manifest): boolean {
  if (step?.op !== "act") return step?.op === "wait" || step?.op === "wait.until";
  const { dev, name } = step;
  return manifest.devices.some(
    ({ role, caps }) =>
      role === dev &&
      caps.custom?.actions?.some((it) => it.name === name && it.until !== undefined),
  );
}

/** Seconds a command stays at least, unless the manifest says otherwise. */
const DEFAULT_HOLD = 0.5;

/** How long a command stays before the next one for the same property, in seconds. */
function holdOf(step: Step, manifest: Manifest): number {
  if (!("dev" in step)) return 0;
  const caps = manifest.devices.find(({ role }) => role === step.dev)?.caps;
  const source =
    step.op === "act"
      ? caps?.custom?.actions?.find(({ name }) => name === step.name)
      : caps?.[step.op.split(".")[0] as "motor" | "light" | "rgb" | "sound" | "position"];
  return source?.hold ?? DEFAULT_HOLD;
}

/** What a step changes: two steps with the same answer do not run at once, the first one stays a while. */
function propertyOf(step: Step, manifest: Manifest): string | undefined {
  switch (step.op) {
    case "motor.run":
    case "motor.stop":
    case "light.set":
    case "rgb.set":
    case "sound.play":
    case "position.set":
      return `${step.dev} ${step.op.split(".")[0]}`;
    case "act": {
      const custom = manifest.devices.find(({ role }) => role === step.dev)?.caps.custom;
      const action = custom?.actions?.find(({ name }) => name === step.name);
      return `${step.dev} ${action?.changes ?? "custom"}`;
    }
    default:
      return undefined;
  }
}

/** Whether the device carries out these steps one right after the other, without any time between. */
export function runAtOnce(steps: readonly Step[], manifest: Manifest): boolean {
  if (steps.some((step) => takesTime(step, manifest))) return false;
  const properties = steps.map((step) => propertyOf(step, manifest));
  return new Set(properties).size === properties.length;
}

/**
 * The indexes of the steps, grouped by the moment at which the device carries them out in the
 * first round. A step that takes time stands alone. Follows "Minimum time" in
 * docs/program-format.md.
 */
export function simultaneous(steps: readonly Step[], manifest: Manifest): number[][] {
  const groups: number[][] = [];
  /** Milliseconds since the last step that took time. */
  let now = 0;
  /** From when on a property may change again. */
  const free = new Map<string | undefined, number>();
  let alone = true;
  steps.forEach((step, index) => {
    const takes = takesTime(step, manifest);
    const property = propertyOf(step, manifest);
    const at = Math.max(now, free.get(property) ?? 0);
    const group = groups.at(-1);
    if (group && !alone && !takes && at === now) group.push(index);
    else groups.push([index]);
    alone = takes;
    if (takes) {
      // Only the time of the program itself counts then.
      now = 0;
      free.clear();
    } else {
      now = at;
      free.set(property, at + Math.round(holdOf(step, manifest) * 1000));
    }
  });
  return groups;
}

/** The steps between two reports. They take no time, so the device does not report them. */
export function stepsBetween(length: number, from: number, to: number): number[] {
  const range = (start: number, end: number) =>
    Array.from({ length: Math.max(0, end - start) }, (_, index) => start + index);
  // Not further along the row: the chain began again in between.
  return to > from ? range(from + 1, to) : [...range(from + 1, length), ...range(0, to)];
}
