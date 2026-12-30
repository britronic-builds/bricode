#!/usr/bin/env node
// Derives code from the schemas in spec/: TypeScript types and validators. The results are
// committed, so that a change of a contract is visible in the diff.
//
//   node tools/generate.mjs          write src/core/generated/
//   node tools/generate.mjs --check  fail if the files there are outdated

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import Ajv2020 from "ajv/dist/2020.js";
import standaloneCode from "ajv/dist/standalone/index.js";
import { compile } from "json-schema-to-typescript";
import { format } from "prettier";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const spec = join(web, "..", "spec");
const target = join(web, "src", "core", "generated");
const read = (file) => JSON.parse(readFileSync(join(spec, file), "utf8"));
const HEADER = "// Generated from spec/ by tools/generate.mjs. Do not edit.\n";

const schemas = {
  program: read("program.schema.json"),
  manifest: read("manifest.schema.json"),
  api: read("api.schema.json"),
};

/** One schema with all definitions of the three files, so that every type exists once. */
function merged() {
  const prefix = { program: "", manifest: "manifest-", api: "msg-" };
  const file = (ref) => ref.split(".")[0];
  const $defs = {};
  const rename = (node, own) => {
    if (Array.isArray(node)) return node.map((item) => rename(item, own));
    if (typeof node !== "object" || node === null) return node;
    const copy = {};
    for (const [key, value] of Object.entries(node)) {
      if (key === "$ref") {
        const [path, pointer = ""] = value.split("#");
        const schema = path ? file(path) : own;
        const inDefs = /^\/\$defs\/([^/]+)$/.exec(pointer);
        if (inDefs) copy.$ref = `#/$defs/${prefix[schema]}${inDefs[1]}`;
        else if (pointer === "") copy.$ref = `#/$defs/${schema}-root`;
        else {
          // A place inside a definition: no name of its own, so copy it.
          const place = pointer.slice(1).split("/");
          Object.assign(
            copy,
            rename(
              place.reduce((at, part) => at[part], schemas[schema]),
              schema,
            ),
          );
        }
      } else copy[key] = rename(value, own);
    }
    return copy;
  };
  for (const [name, schema] of Object.entries(schemas)) {
    const { $defs: definitions, $schema: _s, $id: _i, ...root } = schema;
    for (const [key, value] of Object.entries(definitions)) {
      $defs[prefix[name] + key] = rename(value, name);
    }
    $defs[`${name}-root`] = rename(root, name);
  }
  // Types cannot express if/then: say directly what `do` allows.
  const { immediateAction } = $defs;
  $defs.immediateAction = {
    description: immediateAction.description,
    oneOf: $defs.action.oneOf.map(({ $ref }) => {
      const step = structuredClone($defs[$ref.split("/").pop()]);
      const op = step.properties.op.const;
      const rule = immediateAction.allOf.find((part) => part.if?.properties.op.const === op);
      for (const [field, only] of Object.entries(rule?.then.properties ?? {})) {
        const { $ref: named, ...given } = step.properties[field];
        const full = named ? $defs[named.split("/").pop()] : given;
        step.properties[field] = full.anyOf
          ? { anyOf: full.anyOf.filter((option) => !option.$ref?.endsWith("/expression")) }
          : { ...full, additionalProperties: only.additionalProperties };
      }
      step.title = `do-${op}`;
      return step;
    }),
  };
  return {
    title: "Contracts",
    type: "object",
    properties: Object.fromEntries(
      Object.keys($defs).map((key) => [key, { $ref: `#/$defs/${key}` }]),
    ),
    $defs,
  };
}

async function types() {
  const code = await compile(merged(), "Contracts", {
    additionalProperties: false,
    bannerComment: "",
    format: false,
    ignoreMinAndMaxItems: true,
    strictIndexSignatures: true,
  });
  return HEADER + code;
}

/** What the editor receives and cannot trust. Programs have their own check in program.ts. */
const MESSAGES = ["hello", "state", "run", "programs", "settings", "ok", "error"];

function validators() {
  const ajv = new Ajv2020({
    code: { source: true, esm: true, lines: false },
    strict: false,
    messages: true,
  });
  // The code carries the schemas along; descriptions would only make the package larger.
  for (const schema of Object.values(schemas)) {
    ajv.addSchema(
      JSON.parse(
        JSON.stringify(schema, (key, value) => (key === "description" ? undefined : value)),
      ),
    );
  }
  const refs = { manifest: schemas.manifest.$id };
  for (const name of MESSAGES) refs[name] = `${schemas.api.$id}#/$defs/${name}`;
  let helpers = 0;
  const imports = [];
  const code = standaloneCode(ajv, refs).replaceAll(
    /require\("(ajv\/dist\/runtime\/[^"]+)"\)\.default/g,
    (_, path) => {
      const name = `helper${helpers++}`;
      imports.push(`import * as ${name} from "${path}.js";`);
      // Depending on the bundler, the CommonJS module arrives wrapped once more or not.
      return `(${name}.default.default ?? ${name}.default)`;
    },
  );
  if (code.includes("require(")) throw new Error("the validators still need require()");
  return `${HEADER}${imports.join("\n")}\n${code.replace('"use strict";', "")}\n`;
}

function validatorTypes() {
  const names = ["manifest", ...MESSAGES];
  return `${HEADER}
export interface Validator {
  (data: unknown): boolean;
  errors?: null | { instancePath: string; message?: string }[];
}
${names.map((name) => `export declare const ${name}: Validator;`).join("\n")}
`;
}

const files = {
  "contracts.ts": await format(await types(), { parser: "typescript", printWidth: 100 }),
  "validators.js": validators(),
  "validators.d.ts": validatorTypes(),
};

let outdated = 0;
mkdirSync(target, { recursive: true });
for (const [name, content] of Object.entries(files)) {
  const file = join(target, name);
  if (process.argv.includes("--check")) {
    let current = "";
    try {
      current = readFileSync(file, "utf8");
    } catch {
      // Missing counts as outdated.
    }
    if (current !== content) {
      outdated++;
      console.error(`outdated: src/core/generated/${name}, run: npm run generate`);
    }
  } else writeFileSync(file, content);
}
process.exit(outdated ? 1 : 0);
