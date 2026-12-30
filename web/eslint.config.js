import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";

/** The dependency rules of docs/architecture.md: who must not import what. */
const boundaries = [
  ["src/core", ["runtime", "ui", "levels", "parent", "editor", "preferences", "dev"]],
  ["src/runtime", ["ui", "levels", "parent", "editor", "preferences", "dev"]],
  ["src/ui", ["runtime", "levels", "parent", "editor", "preferences", "dev"]],
  ["src/levels", ["parent", "editor", "preferences", "dev", "runtime/fake", "runtime/websocket"]],
];

export default defineConfig(
  globalIgnores(["dist/", "src/core/generated/", "test-results/"]),
  js.configs.recommended,
  {
    files: ["**/*.ts"],
    extends: [tseslint.configs.strict],
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { varsIgnorePattern: "^_", argsIgnorePattern: "^_" },
      ],
      // A cleanup function or nothing: that is how a project's page is meant to be written.
      "@typescript-eslint/no-invalid-void-type": "off",
      // Hooks of a base class that do nothing by default.
      "@typescript-eslint/no-empty-function": ["error", { allow: ["methods"] }],
    },
  },
  {
    files: ["tools/**"],
    languageOptions: {
      globals: {
        console: "readonly",
        process: "readonly",
        structuredClone: "readonly",
        URL: "readonly",
      },
    },
    rules: { "no-unused-vars": ["error", { varsIgnorePattern: "^_" }] },
  },
  ...boundaries.map(([directory, forbidden]) => ({
    files: [`${directory}/**/*.ts`],
    rules: {
      "no-restricted-imports": [
        "error",
        { patterns: [{ group: forbidden.map((name) => `**/${name}`), message: "Wrong layer." }] },
      ],
    },
  })),
);
