import { defineConfig } from "@playwright/test";

const DEV = 5183;
const BUILT = 5184;

export default defineConfig({
  testDir: "tests/e2e",
  // Every test has its own page and shares nothing with the others.
  fullyParallel: true,
  workers: "100%",
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [["list"], ["github"]] : "list",
  use: {
    baseURL: `http://localhost:${DEV}`,
    browserName: "chromium",
    hasTouch: true,
    isMobile: true,
    locale: "en-GB",
    viewport: { width: 1024, height: 768 },
  },
  projects: [
    { name: "landscape", testIgnore: "built.spec.ts" },
    {
      name: "portrait",
      testMatch: "level?.spec.ts",
      use: { viewport: { width: 768, height: 1024 } },
    },
    {
      name: "built",
      testMatch: "built.spec.ts",
      use: { baseURL: `http://localhost:${BUILT}` },
    },
  ],
  webServer: [
    { command: `npx vite --port ${DEV} --strictPort`, port: DEV },
    { command: `npx vite build && npx vite preview --port ${BUILT} --strictPort`, port: BUILT },
  ],
});
