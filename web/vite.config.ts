import { cpSync, readdirSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

/**
 * Puts the icon sets where the editor looks for them, so that dist/ can go on a device as it
 * is. The base set is already part of the code.
 */
const copyIconsets: Plugin = {
  name: "copy-iconsets",
  apply: "build",
  writeBundle({ dir = "dist" }) {
    for (const entry of readdirSync("iconsets", { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === "base") continue;
      cpSync(`iconsets/${entry.name}`, `${dir}/iconsets/${entry.name}`, { recursive: true });
    }
  },
};

export default defineConfig({
  // The device may serve the editor from any directory.
  base: "./",
  plugins: [copyIconsets],
  server: { fs: { allow: [".."] } },
  build: {
    // A project can write its own page around bricode.js, so its name must not change.
    cssCodeSplit: false,
    rolldownOptions: {
      input: { index: "index.html", bricode: "src/index.ts" },
      preserveEntrySignatures: "strict",
      output: {
        entryFileNames: "[name].js",
        assetFileNames: "bricode[extname]",
      },
    },
  },
});
