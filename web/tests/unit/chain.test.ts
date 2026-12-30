import { describe, expect, test, vi } from "vitest";
import {
  chainIndex,
  chainProgram,
  finishProgram,
  LIMITS,
  programRows,
  rowsProgram,
  runAtOnce,
  simultaneous,
  stepsBetween,
  takesTime,
  type Chain,
  type Manifest,
  type Program,
  type Step,
} from "../../src/core";
import { findTrigger, findVariant, groupsOf, triggersOf } from "../../src/levels/level1/tiles";
import { Icons } from "../../src/ui/icons";
import { manifestOf, manifests, readAll } from "./spec-files";

const steps: Step[] = [
  { op: "motor.run", dev: "train1", speed: "slow" },
  { op: "wait", time: "short" },
  { op: "motor.stop", dev: "train1" },
];
const once: Chain = { steps, count: 1 };
const forever: Chain = { steps, count: "forever" };

describe("picture chain", () => {
  test("becomes a program of level 1, with a repeat around the whole row", () => {
    const manifest = manifestOf("train");
    expect(chainProgram(once).rules).toEqual([{ when: { type: "start" }, do: steps }]);
    expect(chainProgram(forever).rules[0]?.do).toEqual([
      { op: "repeat", count: "forever", do: steps },
    ]);
    for (const chain of [once, forever, { steps, count: 6 as const }]) {
      expect(finishProgram(chainProgram(chain), manifest).level).toBe(1);
    }
  });

  test("finds the tile for a path", () => {
    expect(chainIndex(once, [1])).toBe(1);
    expect(chainIndex(forever, [0, 2])).toBe(2);
    expect(chainIndex(forever, [0])).toBe(steps.length);
    for (const path of [undefined, [], [3], [0, 1]]) expect(chainIndex(once, path)).toBeUndefined();
    for (const path of [[], [1], [0, 3], [0, 1, 0]]) {
      expect(chainIndex(forever, path)).toBeUndefined();
    }
  });

  test("knows which steps the device passed", () => {
    expect(stepsBetween(5, -1, 2)).toEqual([0, 1]);
    expect(stepsBetween(5, 1, 3)).toEqual([2]);
    expect(stepsBetween(5, 3, 1)).toEqual([4, 0]);
    // From the repeat arrow, which comes after the last step.
    expect(stepsBetween(5, 5, 2)).toEqual([0, 1]);
  });

  test("knows which steps take time", () => {
    const station = manifestOf("station");
    expect(takesTime({ op: "wait", time: "short" }, station)).toBe(true);
    expect(takesTime({ op: "act", dev: "display1", name: "board" }, station)).toBe(true);
    expect(takesTime({ op: "motor.stop", dev: "train1" }, station)).toBe(false);
    expect(takesTime({ op: "act", dev: "gate1", name: "blink" }, manifestOf("train"))).toBe(false);
    expect(takesTime(undefined, station)).toBe(false);
  });

  test("knows which steps the device carries out at once", () => {
    const manifest = manifestOf("train");
    const run: Step = { op: "motor.run", dev: "train1", speed: "slow" };
    const stop: Step = { op: "motor.stop", dev: "train1" };
    const red: Step = { op: "rgb.set", dev: "lamp1", color: "red" };
    const signal: Step = { op: "act", dev: "lamp1", name: "signal" };
    expect(runAtOnce([], manifest)).toBe(true);
    expect(runAtOnce([run, red, signal], manifest)).toBe(true);
    expect(runAtOnce([run, red, stop], manifest)).toBe(false);
    expect(runAtOnce([run, { op: "wait", time: "short" }, red], manifest)).toBe(false);
    const changed = structuredClone(manifest);
    const lamp = changed.devices.find(({ role }) => role === "lamp1");
    if (lamp) lamp.caps.custom = { actions: [{ name: "signal", changes: "rgb" }] };
    expect(runAtOnce([red, signal], changed)).toBe(false);
  });
});

interface Vector {
  /** The whole manifest, or the name of an example. */
  manifest: Manifest | string;
  program: Program;
  events?: unknown[];
  expect: { actions: ({ at: number; ok?: boolean } & Record<string, unknown>)[] };
}

describe("steps that act at the same time", () => {
  const manifest = manifestOf("train");
  const run: Step = { op: "motor.run", dev: "train1", speed: "slow" };
  const stop: Step = { op: "motor.stop", dev: "train1" };
  const red: Step = { op: "rgb.set", dev: "lamp1", color: "red" };
  const wait: Step = { op: "wait", time: "short" };

  test("are grouped up to the next step that takes time", () => {
    expect(simultaneous([], manifest)).toEqual([]);
    expect(simultaneous([run, red, wait, wait, stop, red], manifest)).toEqual([
      [0, 1],
      [2],
      [3],
      [4, 5],
    ]);
    expect(simultaneous([run, stop, red], manifest)).toEqual([[0], [1, 2]]);
  });

  test("waiting for a trigger takes time", () => {
    const until: Step = { op: "wait.until", until: { type: "near", dev: "distance1" } };
    expect(takesTime(until, manifest)).toBe(true);
    expect(simultaneous([run, until, red, stop], manifest)).toEqual([[0], [1], [2, 3]]);
  });

  test("the time an earlier command still has counts across groups", () => {
    const slow = structuredClone(manifest);
    const rgb = slow.devices.find(({ role }) => role === "lamp1")?.caps.rgb;
    if (rgb) rgb.hold = 2;
    expect(simultaneous([run, red, stop, red], manifest)).toEqual([
      [0, 1],
      [2, 3],
    ]);
    expect(simultaneous([run, red, stop, red], slow)).toEqual([[0, 1], [2], [3]]);
  });

  // The engine is checked against the same vectors.
  const vectors = readAll<Vector>("vectors", "level1").filter(({ data }) => {
    const [rule] = data.program.rules;
    const steps = rule?.do ?? [];
    return (
      !data.events?.length &&
      steps.length > 1 &&
      steps.every((step) => step.op === "wait" || ("dev" in step && step.dev !== undefined)) &&
      data.expect.actions.length === steps.filter(({ op }) => op !== "wait").length &&
      data.expect.actions.every(({ ok }) => ok !== false)
    );
  });
  test("there are vectors to compare with", () => {
    expect(vectors.length).toBeGreaterThan(3);
  });
  test.each(vectors.map((it) => [it.name, it.data] as const))("%s", (_, data) => {
    const { manifest: it } = data;
    const manifest = typeof it === "string" ? manifestOf(it) : it;
    const steps = data.program.rules[0]?.do ?? [];
    const times: number[] = [];
    for (const group of simultaneous(steps, manifest)) {
      const acting = group.filter((index) => steps[index]?.op !== "wait");
      const at = acting.map((index) => {
        const before = steps.slice(0, index).filter(({ op }) => op !== "wait").length;
        return data.expect.actions[before]?.at;
      });
      expect(new Set(at).size).toBeLessThanOrEqual(1);
      if (at[0] !== undefined) times.push(at[0]);
    }
    // Different groups act at different times, one after the other.
    expect(times).toEqual([...new Set(times)].sort((a, b) => a - b));
  });
});

// Only browsers have it; it decides how an unknown colour is drawn.
vi.stubGlobal("CSS", { supports: () => true });

describe.each(Object.keys(manifests))("tiles for %s", (name) => {
  const manifest = manifestOf(name);
  const groups = groupsOf(manifest, new Icons([], "en"));
  const variants = groups.flatMap(({ kinds }) => kinds.flatMap((kind) => kind.variants));

  test("every variant is a valid step of level 1 and different", () => {
    for (const { step } of variants) {
      const program = chainProgram({ steps: [step], count: 1 });
      expect(finishProgram(program, manifest).level).toBe(1);
    }
    expect(new Set(variants.map(({ step }) => JSON.stringify(step))).size).toBe(variants.length);
  });

  test("every variant of level 2 is valid, every trigger can start a row", () => {
    if (manifest.maxLevel < 2) return;
    const icons = new Icons([], "en");
    const triggers = triggersOf(manifest, icons).flatMap((kind) => kind.variants);
    const steps = groupsOf(manifest, icons, 2)
      .flatMap(({ kinds }) => kinds.flatMap((kind) => kind.variants))
      .map(({ step }) => step);
    for (const { when } of triggers) {
      const program = finishProgram(rowsProgram([{ when, steps: [], count: 1 }]), manifest);
      expect(program.level).toBe(when.type === "start" ? 1 : 2);
    }
    for (const step of steps) {
      expect(finishProgram(chainProgram({ steps: [step], count: 1 }), manifest).level).toBeLessThan(
        3,
      );
    }
    expect(new Set(steps.map((step) => JSON.stringify(step))).size).toBe(steps.length);
  });

  test("the examples of level 2 that are rows can be built", () => {
    const icons = new Icons([], "en");
    const higher = groupsOf(manifest, icons, 2);
    const triggers = triggersOf(manifest, icons);
    const examples = readAll<Program>("examples", "programs", name).map(({ data }) => data);
    for (const row of examples.flatMap((program) => programRows(program) ?? [])) {
      expect(findTrigger(triggers, row.when), JSON.stringify(row.when)).toBeDefined();
      for (const it of row.steps) {
        // The editor leaves the default out.
        const { dir, ...rest } = it as Step & { dir?: string };
        const step = dir === "fwd" ? rest : it;
        expect(findVariant(higher, step), JSON.stringify(step)).toBeDefined();
      }
    }
  });

  test("a full chain stays far below the limits of the format", () => {
    const longest = variants
      .map(({ step }) => step)
      .sort((a, b) => JSON.stringify(b).length - JSON.stringify(a).length)[0] as Step;
    const chain: Chain = { steps: Array<Step>(30).fill(longest), count: "forever" };
    expect(JSON.stringify(chainProgram(chain)).length).toBeLessThan(LIMITS.bytes / 4);
  });

  test("the examples of level 1 can be built", () => {
    const examples = readAll<Program>("examples", "programs", name).map(({ data }) => data);
    for (const program of examples.filter(({ level }) => level === 1)) {
      const [first] = program.rules[0]?.do ?? [];
      const row = first?.op === "repeat" ? first.do : program.rules[0]?.do;
      for (const step of row ?? []) {
        // Forwards is the default; the editor does not write it.
        const { dir, ...rest } = step as { dir?: string };
        expect(findVariant(groups, dir === "rev" ? step : rest)).toBeDefined();
      }
    }
  });
});
