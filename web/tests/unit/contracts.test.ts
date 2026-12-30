import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import {
  checkAction,
  checkManifest,
  checkProgram,
  LIMITS,
  OPS,
  parseProgram,
  Problem,
  TRIGGERS,
  type Location,
  type Manifest,
  type Program,
} from "../../src/core";
import { manifestOf, readAll, spec } from "./spec-files";

interface Invalid {
  kind: "program" | "manifest" | "api" | "vector";
  manifest?: string;
  document?: unknown;
  text?: string;
  padTo?: number;
  expect: { code: string; at?: Location };
}
interface Vector {
  manifest: string | Manifest;
  program: Program;
  events?: { type: string; action?: unknown }[];
}

function problemOf(check: () => unknown): Problem {
  try {
    check();
  } catch (error) {
    if (error instanceof Problem) return error;
    throw error;
  }
  throw new Error("was accepted");
}

describe("examples in spec/", () => {
  test.each(readAll<Manifest>("examples", "manifests"))("$file is accepted", ({ data }) => {
    expect(checkManifest(data)).toBe(data);
  });

  test.each(readAll<Program>("examples", "programs"))(
    "$file is accepted and has the right level",
    ({ text, data, directory }) => {
      const manifest = manifestOf(directory);
      expect(parseProgram(text, manifest)).toEqual(data);
      expect(checkProgram(data, manifest)).toBe(data.level);
    },
  );

  test.each(readAll<Vector>("vectors"))("$file: program and actions", ({ data, directory }) => {
    const { manifest, program, events = [] } = data;
    const checked = checkManifest(typeof manifest === "string" ? manifestOf(manifest) : manifest);
    expect(`level${checkProgram(program, checked)}`).toBe(directory);
    for (const { type, action } of events) if (type === "do") checkAction(action, checked);
  });
});

const invalid = readAll<Invalid>("examples", "invalid");

describe("invalid examples in spec/", () => {
  test.each(invalid.filter(({ data }) => data.kind === "program"))("$file", ({ data }) => {
    const text = (data.text ?? JSON.stringify(data.document)).padEnd(data.padTo ?? 0);
    const problem = problemOf(() => parseProgram(text, manifestOf(data.manifest ?? "")));
    expect({ code: problem.code, at: problem.at }).toEqual({
      code: data.expect.code,
      at: data.expect.at,
    });
  });

  test.each(invalid.filter(({ data }) => data.kind === "manifest"))("$file", ({ data }) => {
    const problem = problemOf(() => checkManifest(data.document));
    expect(problem.code).toBe(data.expect.code);
    // Without `at` only the schema found the problem.
    if (data.expect.at) expect(problem.at).toEqual(data.expect.at);
  });

  const actions = invalid.filter(({ name }) => name.startsWith("api-do-"));
  test.each(actions)("$file is not an immediate action", ({ data }) => {
    problemOf(() => checkAction(data.document, manifestOf("train")));
  });
});

describe("tables", () => {
  const read = (file: string) => JSON.parse(readFileSync(join(spec, file), "utf8"));
  const { $defs } = read("program.schema.json");
  const constants = (union: string, field: string) =>
    $defs[union].oneOf.map(
      ({ $ref }: { $ref: string }) => $defs[$ref.split("/").pop() ?? ""].properties[field].const,
    );

  test("know every op and every trigger of the schema", () => {
    expect(Object.keys(OPS).sort()).toEqual(constants("step", "op").sort());
    expect(Object.keys(TRIGGERS).sort()).toEqual(constants("trigger", "type").sort());
  });

  test("have the limits of the schema", () => {
    const { properties } = read("api.schema.json").$defs.hello.properties.limits;
    for (const [name, value] of Object.entries(LIMITS)) {
      expect(properties[name].maximum).toBe(value);
    }
  });
});

test("null is not an object of arguments, a missing one is fine", () => {
  const manifest = manifestOf("train");
  const blink = { op: "act", dev: "gate1", name: "blink" };
  expect(checkAction(blink, manifest)).toBe(blink);
  expect(() => checkAction({ ...blink, args: null }, manifest)).toThrow(
    expect.objectContaining({ code: "bad-field" }),
  );
});
