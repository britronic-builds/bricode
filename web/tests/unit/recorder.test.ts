import { describe, expect, test, vi } from "vitest";
import {
  chainProgram,
  finishProgram,
  programRows,
  type ImmediateAction,
  type Step,
} from "../../src/core";
import { isRecorded, Recorder } from "../../src/levels/level1/recorder";
import { findVariant, groupsOf } from "../../src/levels/level1/tiles";
import { baseIconset } from "../../src/ui/base-iconset";
import { Icons } from "../../src/ui/icons";
import { manifestOf } from "./spec-files";

const train = manifestOf("train");
const go = (speed: number, dir?: "rev"): ImmediateAction => ({
  op: "motor.run",
  dev: "train1",
  speed,
  ...(dir && { dir }),
});
const HALT: ImmediateAction = { op: "motor.stop", dev: "train1" };
const HORN: ImmediateAction = { op: "sound.play", dev: "train1", sound: "horn" };
const wait = (time: number): Step => ({ op: "wait", time });

function record(
  events: readonly (readonly [number, ImmediateAction])[],
  { end = events.at(-1)?.[0] ?? 0, most = 48, manifest = train } = {},
) {
  let time = 0;
  const recorder = new Recorder(
    manifest,
    (steps) => steps.length <= most,
    () => time,
  );
  for (const [at, action] of events) {
    time = 5000 + at;
    recorder.add(action);
  }
  time = 5000 + end;
  return recorder;
}

/** Percent times seconds: how far the train gets, backwards counts as less. */
function way(steps: readonly Step[]): number {
  let speed = 0;
  let result = 0;
  for (const step of steps) {
    if (step.op === "motor.run") speed = Number(step.speed) * (step.dir === "rev" ? -1 : 1);
    else if (step.op === "motor.stop") speed = 0;
    else if (step.op === "wait") result += speed * Number(step.time);
  }
  return result;
}
const duration = (steps: readonly Step[]) =>
  steps.reduce((sum, step) => sum + (step.op === "wait" ? Number(step.time) : 0), 0);

vi.stubGlobal("CSS", { supports: () => true });

describe("recorder", () => {
  test("keeps speeds, directions and pauses, and begins with the first action", () => {
    const steps = record([
      [0, go(40)],
      [2340, go(75)],
      [4000, HORN],
      [5210, HALT],
      [6500, go(30, "rev")],
      [8000, HALT],
    ]).finish();
    expect(steps).toEqual([
      go(40),
      wait(2.3),
      go(75),
      wait(1.7),
      HORN,
      wait(1.2),
      HALT,
      wait(1.3),
      go(30, "rev"),
      wait(1.5),
      HALT,
    ]);
  });

  test("stops a motor that is still running at the end", () => {
    const recorder = record([[0, go(40)]], { end: 3000 });
    expect(recorder.running()).toEqual(["train1"]);
    expect(recorder.steps()).toEqual([go(40)]);
    expect(recorder.finish()).toEqual([go(40), wait(3), HALT]);
  });

  test("rounding does not add up", () => {
    const events = Array.from({ length: 20 }, (_, i) => [i * 1040, HORN] as const);
    expect(duration(record(events).finish())).toBeCloseTo((19 * 1040) / 1000, 1);
  });

  test("always leaves a pause, so that the minimum time never applies", () => {
    const steps = record([
      [0, go(40)],
      [20, HORN],
      [40, HALT],
    ]).finish();
    expect(steps).toEqual([go(40), wait(0.1), HORN, wait(0.1), HALT]);
  });

  test("a quick move of the slider becomes few steps and gets the train as far", () => {
    const events = Array.from({ length: 7 }, (_, i) => [i * 100, go(30 + i * 10)] as const);
    const recorder = record([...events, [3000, HALT]]);
    const steps = recorder.finish();
    expect(steps.filter(({ op }) => op === "motor.run").length).toBeLessThanOrEqual(3);
    expect(steps.at(-3)).toEqual(go(90));
    expect(duration(steps)).toBe(3);
    const real = events.reduce((sum, _, i) => sum + (30 + i * 10) * (i < 6 ? 0.1 : 2.4), 0);
    expect(Math.abs(way(steps) - real) / real).toBeLessThan(0.05);
  });

  test("a slow move of the slider stays a gradual one", () => {
    const events = Array.from({ length: 61 }, (_, i) => [i * 160, go(30 + i)] as const);
    const steps = record([...events, [12000, HALT]]).finish();
    const speeds = steps.flatMap((step) => (step.op === "motor.run" ? [Number(step.speed)] : []));
    expect(speeds.length).toBeGreaterThan(5);
    expect(speeds.length).toBeLessThan(20);
    expect(speeds).toEqual([...speeds].sort((a, b) => a - b));
    const real = events.reduce((sum, _, i) => sum + (30 + i) * (i < 60 ? 0.16 : 2.4), 0);
    expect(Math.abs(way(steps) - real) / real).toBeLessThan(0.05);
  });

  // A motor may not move at all below a certain speed: then everything above counts all the more.
  test.each([0, 17])(
    "a gradual start and halt get the train as far (it moves above %i)",
    (from) => {
      const speeds = [20, 21, 23, 26, 29, 33, 38, 44, 50, 55, 60];
      const up = speeds.map((speed, i) => [i * 120, go(speed)] as const);
      const down = [...speeds].reverse().map((speed, i) => [5000 + i * 120, go(speed)] as const);
      const events = [...up, ...down, [6500, HALT]] as const;
      const steps = record(events).finish();
      expect(duration(steps)).toBeCloseTo(6.5);
      expect(steps.length).toBeLessThan(20);
      const moved = (list: readonly Step[]) =>
        way(list.map((it) => (it.op === "motor.run" ? go(Number(it.speed) - from) : it)));
      const real = events.reduce((sum, [at, action], i) => {
        const speed = action.op === "motor.run" ? Number(action.speed) - from : 0;
        return sum + (speed * ((events[i + 1]?.[0] ?? at) - at)) / 1000;
      }, 0);
      expect(Math.abs(moved(steps) / real - 1)).toBeLessThan(0.01);
    },
  );

  test("a small change of a slow speed stays: it matters most there", () => {
    const steps = record([
      [0, go(20)],
      [1500, go(21)],
      [4900, HALT],
    ]).finish();
    expect(steps).toEqual([go(20), wait(1.5), go(21), wait(3.4), HALT]);
  });

  test("never drops a stop or a change of direction, however short", () => {
    const events = [
      [0, go(50)],
      [1000, HALT],
      [1150, go(50)],
      [2000, go(50, "rev")],
      [2200, go(50)],
      [4000, HALT],
    ] as const;
    expect(
      record(events)
        .finish()
        .filter(({ op }) => op !== "wait"),
    ).toEqual(events.map(([, action]) => action));
  });

  test("the same speed again is no new step", () => {
    const steps = record([
      [0, go(50)],
      [1000, go(50)],
      [2000, HALT],
      [2500, HALT],
    ]).finish();
    expect(steps).toEqual([go(50), wait(2), HALT]);
  });

  test("what did not work is not part of it", () => {
    const recorder = record([]);
    recorder.add(go(50))();
    expect(recorder.empty).toBe(true);
    expect(recorder.finish()).toEqual([]);
  });

  test("ends when there is no room, and keeps what fits, with the motor stopped", () => {
    const events = Array.from({ length: 20 }, (_, i) => [i * 2000, i % 2 ? HALT : go(50)] as const);
    const recorder = record(events, { most: 10 });
    expect(recorder.steps()).toBeUndefined();
    const steps = recorder.finish();
    expect(steps.length).toBeLessThanOrEqual(10);
    expect(steps.length).toBeGreaterThan(6);
    expect(steps.at(-1)).toEqual(HALT);
  });

  test("two motors at the same time do not mix", () => {
    const manifest = structuredClone(train);
    const [first] = manifest.devices;
    if (!first) throw new Error("no device");
    manifest.devices.push({ ...first, role: "train2" });
    const other = { ...go(50), dev: "train2" } as ImmediateAction;
    const recorder = record(
      [
        [0, go(50)],
        [1000, other],
        [2000, HALT],
      ],
      { end: 3000, manifest },
    );
    expect(recorder.running()).toEqual(["train2"]);
    expect(recorder.finish()).toEqual([
      go(50),
      wait(1),
      other,
      wait(1),
      HALT,
      wait(1),
      { op: "motor.stop", dev: "train2" },
    ]);
  });

  test("after an action that waits for the child the chain goes on at once", () => {
    const board = { op: "act", dev: "display1", name: "board" } as const;
    const manifest = manifestOf("station");
    const dev = manifest.devices.find(({ caps }) => caps.custom)?.role ?? "";
    const steps = record(
      [
        [0, { ...board, dev }],
        [7000, go(50)],
        [8000, HALT],
      ],
      { manifest },
    ).finish();
    expect(steps).toEqual([{ ...board, dev }, go(50), wait(1), HALT]);
  });

  test("makes a valid program that comes back as tiles with the exact numbers", () => {
    const steps = record([
      [0, go(47)],
      [2300, go(35, "rev")],
      [4000, HALT],
    ]).finish();
    const program = finishProgram(chainProgram({ steps, count: 2 }), train);
    expect(program.level).toBe(2);
    expect(programRows(program)).toEqual([{ when: { type: "start" }, steps, count: 2 }]);
    expect(isRecorded(steps)).toBe(true);
    expect(isRecorded([...steps, { op: "wait", time: "short" }])).toBe(false);
    const groups = groupsOf(train, new Icons([baseIconset], "en"));
    for (const step of steps) {
      const found = findVariant(groups, step);
      expect(found?.kind.variants[found.index]?.step).toEqual(step);
    }
    expect(findVariant(groups, { ...go(47), dev: "other" })).toBeUndefined();
    // Tapping goes on to the usual speeds.
    expect(findVariant(groups, go(47))?.kind.variants.map(({ step }) => step)).toMatchObject([
      { speed: 47 },
      { speed: "slow" },
      { speed: "medium" },
      { speed: "fast" },
    ]);
  });
});
