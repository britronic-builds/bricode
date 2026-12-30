import { expect, test } from "vitest";
import { nextSpeed } from "../../src/parent/speeds";

test("speeds go in steps of five and keep their order", () => {
  const speeds = { slow: 30, medium: 42, fast: 90 };
  expect(nextSpeed(speeds, "slow", -1, 100)).toBe(25);
  expect(nextSpeed(speeds, "slow", 1, 100)).toBe(35);
  expect(nextSpeed({ ...speeds, slow: 35 }, "slow", 1, 100)).toBeUndefined();
  expect(nextSpeed({ ...speeds, slow: 5 }, "slow", -1, 100)).toBeUndefined();
  expect(nextSpeed(speeds, "medium", -1, 100)).toBe(40);
  expect(nextSpeed(speeds, "medium", 1, 100)).toBe(45);
  expect(nextSpeed(speeds, "fast", 1, 100)).toBe(95);
  expect(nextSpeed(speeds, "fast", 1, 90)).toBeUndefined();
});

test("speeds that a limit has pushed together can be moved apart", () => {
  const speeds = { slow: 30, medium: 50, fast: 50 };
  expect(nextSpeed(speeds, "medium", -1, 50)).toBe(45);
  expect(nextSpeed(speeds, "medium", 1, 50)).toBeUndefined();
  expect(nextSpeed(speeds, "fast", -1, 50)).toBeUndefined();
});
