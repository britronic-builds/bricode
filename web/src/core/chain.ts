// The picture chain of level 1: one row of steps, and how often it runs.

import type { Manifest, Program, Step } from "./types";

/** `1` is a chain without a repeat arrow. */
export type ChainCount = 1 | 2 | 3 | 4 | 5 | 6 | "forever";
export const CHAIN_COUNTS: readonly ChainCount[] = [1, 2, 3, 4, 5, 6, "forever"];

/** The steps of the row and how often they run. */
export interface Chain {
  steps: readonly Step[];
  count: ChainCount;
}

/** The program a chain stands for: one rule that begins with the start. */
export function chainProgram({ steps, count }: Chain): Program {
  const row = structuredClone(steps) as Step[];
  const all: Step[] = count === 1 ? row : [{ op: "repeat", count, do: row }];
  return { v: 1, level: 1, rules: [{ when: { type: "start" }, do: all }] };
}

/** The other way round; undefined if the program is not a chain. */
export function programChain({ rules }: Program): Chain | undefined {
  const [rule] = rules;
  if (rules.length !== 1 || rule?.when.type !== "start") return undefined;
  const isRow = (steps: readonly Step[]) => steps.every(({ op }) => op !== "repeat" && op !== "if");
  const [first] = rule.do;
  if (rule.do.length === 1 && first?.op === "repeat") {
    const count = CHAIN_COUNTS.find((it) => it === first.count);
    return count !== undefined && isRow(first.do) ? { steps: first.do, count } : undefined;
  }
  return isRow(rule.do) ? { steps: rule.do, count: 1 } : undefined;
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
  if (step?.op !== "act") return step?.op === "wait";
  const { dev, name } = step;
  return manifest.devices.some(
    ({ role, caps }) =>
      role === dev &&
      caps.custom?.actions?.some((it) => it.name === name && it.until !== undefined),
  );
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

/** The steps between two reports. They take no time, so the device does not report them. */
export function stepsBetween(length: number, from: number, to: number): number[] {
  const range = (start: number, end: number) =>
    Array.from({ length: Math.max(0, end - start) }, (_, index) => start + index);
  // Not further along the row: the chain began again in between.
  return to > from ? range(from + 1, to) : [...range(from + 1, length), ...range(0, to)];
}
