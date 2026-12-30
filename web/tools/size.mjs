#!/usr/bin/env node
// Prints the gzip size of the built package and fails if it is over the limit of
// docs/architecture.md.

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const LIMIT_KB = 300;
const dist = fileURLToPath(new URL("../dist/", import.meta.url));

let total = 0;
console.log("| File | gzip kB |\n|---|---:|");
for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
  if (!entry.isFile()) continue;
  const file = join(entry.parentPath, entry.name);
  const size = gzipSync(readFileSync(file), { level: 9 }).length / 1000;
  total += size;
  console.log(`| ${file.slice(dist.length)} | ${size.toFixed(1)} |`);
}
console.log(`| **Total** (limit ${LIMIT_KB}) | **${total.toFixed(1)}** |`);
if (total > LIMIT_KB) process.exit(1);
