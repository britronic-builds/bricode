import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Manifest } from "../../src/core";

export const spec = join(dirname(fileURLToPath(import.meta.url)), "../../../spec");

export interface SpecFile<T> {
  /** Path below spec/. */
  file: string;
  /** File name without ".json". */
  name: string;
  /** Name of the directory. */
  directory: string;
  text: string;
  data: T;
}

export function readAll<T>(...path: string[]): SpecFile<T>[] {
  return readdirSync(join(spec, ...path), { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith(".json") && !file.endsWith(".schema.json"))
    .sort()
    .map((file) => {
      const text = readFileSync(join(spec, ...path, file), "utf8");
      return {
        file: join(...path, file),
        name: basename(file, ".json"),
        directory: basename(dirname(join(...path, file))),
        text,
        data: JSON.parse(text) as T,
      };
    });
}

export const manifests = Object.fromEntries(
  readAll<Manifest>("examples", "manifests").map(({ name, data }) => [name, data]),
);

export function manifestOf(name: string): Manifest {
  const manifest = manifests[name];
  if (!manifest) throw new Error(`no example manifest "${name}"`);
  return structuredClone(manifest);
}
