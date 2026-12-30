#!/usr/bin/env node
// Checks everything in spec/: schemas, examples, invalid examples, vectors, and the JSON
// examples in docs/. See spec/README.md. Exit code 0 only if everything is right.
//
//   node check-spec.mjs                   check
//   node check-spec.mjs --write-coverage  also rewrite the coverage tables in spec/README.md

import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";
import Ajv2020 from "ajv/dist/2020.js";
import { coverageTable, elementsOf, ELEMENTS } from "./coverage.mjs";
import {
  checkAction,
  checkManifest,
  checkProgram,
  checkProgramText,
  LIMITS,
  Problem,
  resolvedActionProblem,
} from "./rules.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const spec = join(root, "spec");
const name = (file) => relative(spec, file);
const read = (file) => JSON.parse(readFileSync(file, "utf8"));
const list = (...path) =>
  readdirSync(join(spec, ...path), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".json"))
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();

let failures = 0;
const fail = (where, message) => {
  failures++;
  console.error(`FAIL ${where}: ${message}`);
};
/** Runs `check` and reports whatever it throws. */
const attempt = (where, check) => {
  try {
    return check();
  } catch (error) {
    if (!(error instanceof Problem) && !(error instanceof SyntaxError)) throw error;
    const at = error.at ? ` at ${JSON.stringify(error.at)}` : "";
    fail(where, `${error.code ?? "bad-json"}${at}: ${error.message}`);
    return undefined;
  }
};

// ---------------------------------------------------------------------------- schemas

/** Same schema, but unknown fields are errors: finds typing errors in our own files. */
function closed(schema) {
  if (Array.isArray(schema)) return schema.map(closed);
  if (typeof schema !== "object" || schema === null) return schema;
  const copy = Object.fromEntries(
    Object.entries(schema).map(([key, value]) => [key, closed(value)]),
  );
  if (copy.type === "object" && copy.properties && !("additionalProperties" in copy)) {
    copy.additionalProperties = false;
  }
  return copy;
}

const FILES = [
  "program.schema.json",
  "manifest.schema.json",
  "api.schema.json",
  "vectors/vector.schema.json",
];
const compile = (change) => {
  const ajv = new Ajv2020({
    allErrors: false,
    strict: true,
    allowUnionTypes: true,
    strictRequired: false,
  });
  const schemas = FILES.map((file) => change(read(join(spec, file))));
  schemas.forEach((schema) => ajv.addSchema(schema));
  const [ofProgram, manifest, api, vector] = schemas.map((schema) => ajv.getSchema(schema.$id));
  const message = (t) => ajv.getSchema(`${schemas[2].$id}#/$defs/${t}`);
  return { program: ofProgram, manifest, api, vector, message };
};
const open = compile((schema) => schema);
const strict = compile(closed);

const program = read(join(spec, "program.schema.json"));
const complain = (validate) =>
  validate.errors.map((e) => `${e.instancePath || "/"} ${e.message}`).join("; ");
const expectValid = (where, validate, data) => {
  if (validate(data)) return true;
  fail(where, complain(validate));
  return false;
};

/** Without `oneOf` over all messages, so that the text names the real problem. */
function messageProblem(message) {
  const validate = typeof message?.t === "string" && open.message(message.t);
  if (open.api(message)) return undefined;
  if (!validate) return `unknown message type ${JSON.stringify(message?.t)}`;
  const actions = program.$defs.action.oneOf.map(
    ({ $ref }) => program.$defs[$ref.split("/").pop()],
  );
  if (message.t === "do" && !actions.some((action) => action.properties.op.const === message.op)) {
    return `${JSON.stringify(message.op)} cannot be executed immediately`;
  }
  validate(message);
  return complain(validate);
}

// --------------------------------------------------------------------------- examples

const uses = new Map();
const cover = (file, program, manifest) => {
  for (const element of elementsOf(program, manifest)) {
    if (!uses.has(element)) uses.set(element, []);
    uses.get(element).push(name(file));
  }
};

const manifests = new Map();
for (const file of list("examples", "manifests")) {
  const manifest = read(file);
  if (!expectValid(name(file), strict.manifest, manifest)) continue;
  attempt(name(file), () => checkManifest(manifest));
  manifests.set(basename(file, ".json"), manifest);
}

function checkLevel(where, { level: stated }, level) {
  if (level !== undefined && stated !== level) {
    fail(where, `level is ${stated}, but the program needs ${level}`);
  }
}

// Programs lie in a directory named after their manifest.
const programs = list("examples", "programs");
for (const file of programs) {
  const text = readFileSync(file, "utf8");
  const example = JSON.parse(text);
  const manifest = manifests.get(basename(dirname(file)));
  if (!manifest) fail(name(file), "no manifest with the name of the directory");
  else if (expectValid(name(file), strict.program, example)) {
    checkLevel(
      name(file),
      example,
      attempt(name(file), () => checkProgramText(text, manifest)),
    );
    cover(file, example, manifest);
  }
}

// ------------------------------------------------------------------------ API sessions

const messageTypes = new Set();
const sessions = list("examples", "api");
for (const file of sessions) {
  let manifest;
  read(file).messages.forEach(({ from, message }, index) => {
    const where = `${name(file)} message ${index}`;
    const problem = messageProblem(message);
    if (problem) return fail(where, problem);
    messageTypes.add(message.t);
    const side = open.message(from === "device" ? "fromDevice" : "fromEditor");
    if (!message.t.startsWith("x.") && !side(message))
      fail(where, `${message.t} does not come from the ${from}`);
    if (message.t === "manifest") {
      manifest = message.manifest;
      attempt(where, () => checkManifest(manifest));
    }
    if (message.data) attempt(where, () => checkProgram(message.data, manifest));
    if (message.t === "do") attempt(where, () => checkAction(message, manifest));
    return undefined;
  });
}
const api = read(join(spec, "api.schema.json"));
for (const side of ["fromDevice", "fromEditor"]) {
  for (const { $ref } of api.$defs[side].oneOf) {
    const type = $ref.split("/").pop();
    if (!messageTypes.has(type)) fail("examples/api", `no example for the message ${type}`);
  }
}

// ------------------------------------------------------------------- invalid examples

/** Checks a document the way a receiver would; returns the Problem and who found it. */
function judge(example, manifest) {
  const { kind, document } = example;
  const text = (example.text ?? JSON.stringify(document)).padEnd(example.padTo ?? 0);
  if (kind === "api") {
    const message = messageProblem(document);
    return { by: "schema", problem: message && new Problem("bad-message", undefined, message) };
  }
  if (kind === "vector") {
    const problems = [];
    checkVector(document, manifests.get(document.manifest), (message) => problems.push(message));
    const by = open.vector(document) ? "rule" : "schema";
    return {
      by,
      problem: problems[0] && new Problem("bad-vector", undefined, problems.join("; ")),
    };
  }
  let schemaOk = false;
  try {
    schemaOk = open[kind](JSON.parse(text));
  } catch {
    // Not JSON: the program check below reports it.
  }
  try {
    if (kind === "program") checkProgramText(text, manifest);
    else if (schemaOk) checkManifest(document);
    else throw new Problem("bad-field", undefined, complain(open.manifest));
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return { by: schemaOk ? "rule" : "schema", problem: error };
  }
  return { by: schemaOk ? "nobody" : "schema" };
}

const invalid = list("examples", "invalid");
const provoked = new Set();
for (const file of invalid) {
  const example = read(file);
  const { by, problem } = judge(example, manifests.get(example.manifest));
  if (!problem) {
    fail(name(file), by === "schema" ? "only the schema rejects it" : "is accepted");
    continue;
  }
  provoked.add(problem.code);
  const got = { by, code: problem.code, message: problem.message };
  if (problem.at) got.at = problem.at;
  if (!isDeepStrictEqual(got, example.expect)) {
    fail(
      name(file),
      `\n  expected ${JSON.stringify(example.expect)}\n  got      ${JSON.stringify(got)}`,
    );
  }
}
// These depend on the state of the device, not on a document.
const RUNTIME_CODES = ["busy", "not-found", "storage-full", "failed"];
for (const code of api.$defs.errorCode.anyOf[0].enum) {
  if (!provoked.has(code) && !RUNTIME_CODES.includes(code)) {
    fail("examples/invalid", `no example for the code ${code}`);
  }
}

// ---------------------------------------------------------------------------- vectors

/** The step at a path, or undefined. */
function stepAt(rule, path) {
  let steps = rule?.do;
  let step;
  for (let i = 0; i < path.length; i++) {
    if (step?.op === "if") steps = [step.then, step.else][path[i++]];
    else if (step) steps = step.do;
    step = steps?.[path[i]];
    if (!step) return undefined;
  }
  return step;
}

/** Checks events and expectations; calls `problem` with a text for everything wrong. */
function checkVector(vector, manifest, problem) {
  const events = vector.events ?? [];
  const ordered = (items, what) => {
    items.forEach(({ at }, i) => {
      if (at > vector.until) problem(`${what} ${i} is after the end`);
      if (i > 0 && at < items[i - 1].at) problem(`${what} ${i} is not in order of time`);
    });
  };
  ordered(events, "event");
  ordered(vector.expect.actions, "action");
  ordered(vector.expect.run, "run state");

  const caps = (dev) => manifest.devices.find((d) => d.role === dev)?.caps;
  const known = {
    color: (e) => {
      const sensor = caps(e.dev)?.["color-sensor"];
      return sensor && (e.color === "none" || sensor.colors.includes(e.color));
    },
    value: (e) => e.key in (caps(e.dev)?.["distance-sensor"]?.values ?? {}),
    button: (e) => caps(e.dev)?.buttons?.buttons.some((b) => b.name === e.button),
    event: (e) => caps(e.dev)?.custom?.events?.some((c) => c.name === e.name),
    fail: (e) => caps(e.dev),
  };
  for (const event of [...(vector.before ?? []), ...events]) {
    if (event.type === "do") {
      try {
        checkAction(event.action, manifest);
      } catch (error) {
        if (!(error instanceof Problem)) throw error;
        problem(`${error.code} in the immediate action at ${event.at}: ${error.message}`);
      }
    } else if (known[event.type] && !known[event.type](event)) {
      problem(`event does not match the manifest: ${JSON.stringify(event)}`);
    }
  }
  for (const action of vector.expect.actions) {
    const reason = resolvedActionProblem(action, manifest);
    if (reason) problem(`impossible action ${JSON.stringify(action)}: ${reason}`);
  }
  for (const { at, state, rules, failed = [] } of vector.expect.run) {
    if (state === "stopped" && rules.length > 0) problem(`stopped with active rules at ${at}`);
    for (const { rule, path } of [...rules, ...failed]) {
      if (path && !stepAt(vector.program.rules[rule], path)) {
        problem(`no step at rule ${rule}, path ${JSON.stringify(path)} (run state at ${at})`);
      }
    }
  }
}

const counts = { 1: 0, 2: 0, 3: 0 };
for (const file of list("vectors").filter((f) => basename(f) !== "vector.schema.json")) {
  const vector = read(file);
  const { vector: validate } = vector.allowUnknown ? open : strict;
  if (!expectValid(name(file), validate, vector)) continue;
  const manifest =
    typeof vector.manifest === "string" ? manifests.get(vector.manifest) : vector.manifest;
  if (!manifest) {
    fail(name(file), `unknown manifest ${vector.manifest}`);
    continue;
  }
  attempt(name(file), () => checkManifest(manifest));
  const level = attempt(name(file), () => checkProgram(vector.program, manifest));
  if (level === undefined) continue;
  checkLevel(name(file), vector.program, level);
  if (basename(dirname(file)) !== `level${level}`) fail(name(file), `belongs into level${level}/`);
  checkVector(vector, manifest, (message) => fail(name(file), message));
  cover(file, vector.program, manifest);
  counts[level]++;
}

// ------------------------------------------------------------------------------- docs

// The contract documents show complete examples; they have to be right as well.
const docExample = (file, validate, key = "v") => {
  const text = readFileSync(join(root, "docs", file), "utf8");
  const blocks = [...text.matchAll(/^```json\n(.*?)^```/gms)].map((match) => JSON.parse(match[1]));
  const example = blocks.find((block) => block[key] !== undefined);
  if (!example) fail(`docs/${file}`, "no complete example found");
  return example && expectValid(`docs/${file}`, validate, example) ? example : undefined;
};
const docManifest = docExample("device-manifest.md", strict.manifest);
const docProgram = docExample("program-format.md", strict.program);
docExample("runtime-api.md", open.api, "t");
if (docManifest) attempt("docs/device-manifest.md", () => checkManifest(docManifest));
if (docManifest && docProgram) {
  checkLevel(
    "docs/program-format.md",
    docProgram,
    attempt("docs/program-format.md", () => checkProgram(docProgram, docManifest)),
  );
}

// --------------------------------------------------------------------------- limits

const limits = api.$defs.hello.properties.limits.properties;
for (const [key, value] of Object.entries(LIMITS)) {
  if (limits[key].maximum !== value) fail("api.schema.json", `limit ${key} differs from rules.mjs`);
}

// -------------------------------------------------------------------------- coverage

for (const element of Object.values(ELEMENTS).flat()) {
  if (!uses.has(element)) fail("coverage", `no example or vector uses "${element}"`);
}
const readme = join(spec, "README.md");
const [START, END] = ["<!-- coverage:start -->\n", "<!-- coverage:end -->"];
const text = readFileSync(readme, "utf8");
const from = text.indexOf(START) + START.length;
const to = text.indexOf(END);
const table = coverageTable(uses);
if (process.argv.includes("--write-coverage")) {
  writeFileSync(readme, text.slice(0, from) + table + "\n" + text.slice(to));
} else if (text.slice(from, to) !== table + "\n") {
  fail("spec/README.md", "coverage tables are outdated, run: npm run coverage");
}

if (failures > 0) {
  console.error(`\n${failures} problem(s)`);
  process.exit(1);
}
console.log(
  `spec ok: ${manifests.size} manifests, ${programs.length} programs, ${sessions.length} API session(s), ` +
    `${invalid.length} invalid examples, vectors level 1/2/3: ${counts[1]}/${counts[2]}/${counts[3]}`,
);
