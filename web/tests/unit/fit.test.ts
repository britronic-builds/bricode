import { expect, test } from "vitest";
import { tileFor, tileSizes } from "../../src/ui/fit";

const gap = { width: 14, height: 18 };

test("sizes go down to the smallest tile a child can hit", () => {
  expect(tileSizes(76)).toEqual([76, 72, 68, 64]);
  expect(tileSizes(64)).toEqual([64]);
});

test("few tiles are large, many get smaller, and never too small", () => {
  const box = { width: 1094, height: 422 };
  expect(tileFor(10, box, gap, 96)).toBe(96);
  expect(tileFor(31, box, gap, 96)).toBe(92);
  expect(tileFor(50, box, gap, 96)).toBe(68);
  expect(tileFor(500, box, gap, 96)).toBe(64);
  expect(tileFor(1, { width: 10, height: 10 }, gap, 96)).toBe(64);
});
