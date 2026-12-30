import { describe, expect, test } from "vitest";
import {
  emptyProgram,
  finishProgram,
  insertStep,
  removeStep,
  replaceStep,
  stepAt,
  type Program,
  type Step,
} from "../../src/core";
import { manifestOf } from "./spec-files";

const stop: Step = { op: "motor.stop", dev: "train1" };
const wait: Step = { op: "wait", time: "short" };
const nested: Program = {
  v: 1,
  rules: [
    {
      when: { type: "start" },
      do: [
        wait,
        { op: "repeat", count: 2, do: [{ op: "if", cond: 1, then: [wait], else: [wait, stop] }] },
      ],
    },
  ],
};

describe("program model", () => {
  test("finds steps by the path of the runtime API", () => {
    expect(stepAt(nested, { rule: 0, path: [0] })).toEqual(wait);
    expect(stepAt(nested, { rule: 0, path: [1, 0, 1, 1] })).toEqual(stop);
    expect(stepAt(nested, { rule: 0, path: [1, 0, 0, 1] })).toBeUndefined();
    expect(stepAt(nested, { rule: 0, path: [0, 0] })).toBeUndefined();
    expect(stepAt(nested, { rule: 1, path: [0] })).toBeUndefined();
  });

  test("inserts, replaces and removes without touching the original", () => {
    const place = { rule: 0, path: [0] };
    const empty = emptyProgram();
    const one = insertStep(empty, place, wait);
    const two = insertStep(one, place, stop);
    expect(two.rules[0]?.do).toEqual([stop, wait]);
    expect(removeStep(two, place).rules[0]?.do).toEqual([wait]);
    expect(replaceStep(two, place, wait).rules[0]?.do).toEqual([wait, wait]);
    expect(empty).toEqual(emptyProgram());
    expect(one.rules[0]?.do).toEqual([wait]);
  });

  test("changes steps inside if and repeat", () => {
    const changed = removeStep(nested, { rule: 0, path: [1, 0, 1, 0] });
    expect(stepAt(changed, { rule: 0, path: [1, 0, 1, 0] })).toEqual(stop);
    expect(() => insertStep(nested, { rule: 0, path: [0, 0] }, stop)).toThrow(RangeError);
  });

  test("finishes a program: level and rounded durations", () => {
    const manifest = manifestOf("train");
    const program = insertStep(emptyProgram(), { rule: 0, path: [0] }, stop);
    expect(finishProgram(program, manifest).level).toBe(1);

    const exact = insertStep(program, { rule: 0, path: [0] }, { op: "wait", time: 1.26 });
    const signal: Step = {
      op: "act",
      dev: "gate1",
      name: "signal",
      args: { color: "red", time: 0.44 },
    };
    const finished = finishProgram(insertStep(exact, { rule: 0, path: [1] }, signal), manifest);
    expect(finished.level).toBe(2);
    expect(finished.rules[0]?.do.slice(0, 2)).toEqual([
      { op: "wait", time: 1.3 },
      { ...signal, args: { color: "red", time: 0.4 } },
    ]);
    expect(finishProgram(nested, manifest).level).toBe(3);
  });
});
