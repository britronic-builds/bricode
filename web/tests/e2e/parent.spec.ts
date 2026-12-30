import { expect, test, type Page } from "@playwright/test";
import type { Manifest } from "../../src/core";
import type { FakeRuntime } from "../../src/runtime";
import {
  emulate,
  expectLargeTargets,
  holdLocks,
  openEditor,
  openParentArea,
  sentMessages,
  visibleTexts,
} from "./editor-page";

test("opens only after holding both locks", async ({ page }) => {
  await openEditor(page, "train");
  const parent = page.locator("[data-parent]");
  await holdLocks(page, [0], 3400);
  await expect(parent).toHaveCount(0);
  await holdLocks(page, [0, 1], 1500);
  await page.waitForTimeout(1800);
  await expect(parent).toHaveCount(0);
  await openParentArea(page);
  await expectLargeTargets(page.locator("button"));
  // Stop works everywhere.
  await page.locator(".bc-stop").tap();
  expect(await sentMessages(page)).toEqual([{ t: "stop" }]);
  await parent.getByRole("button", { name: "Close" }).tap();
  await expect(parent).toHaveCount(0);
  expect(await visibleTexts(page)).toEqual([]);
});

test("one lock is enough with a keyboard", async ({ page }) => {
  await openEditor(page, "train");
  await page.locator(".bc-lock").first().focus();
  await page.keyboard.down("Enter");
  await expect(page.locator("[data-parent]")).toBeVisible({ timeout: 4000 });
  await page.keyboard.up("Enter");
  await expect(page.locator("[data-parent]")).toBeVisible();
});

test("offers the levels up to maxLevel; those that do not exist yet are locked", async ({
  page,
}) => {
  await openEditor(page, "lights");
  let parent = await openParentArea(page);
  await expect(parent.locator(".bc-level")).toHaveCount(3);
  await expect(parent.locator('[data-level="0"]')).toBeEnabled();
  await expect(parent.locator('[data-level="0"]')).toHaveAttribute("aria-pressed", "true");
  await expect(parent.locator('[data-level="1"]')).toBeEnabled();
  await expect(parent.locator('[data-level="2"]')).toBeEnabled();
  await parent.locator('[data-level="0"]').tap();
  await expect
    .poll(() => sentMessages(page))
    .toEqual([{ t: "settings.set", settings: { level: 0 } }]);

  await openEditor(page, "train");
  parent = await openParentArea(page);
  await expect(parent.locator('[data-level="3"]')).toBeDisabled();
  await expect(parent.locator('[data-level="3"]')).toContainText("coming later");
});

test("a level that does not exist falls back to one that does", async ({ page }) => {
  await openEditor(page, "train");
  await emulate(page, { t: "settings", settings: { level: 3 } });
  await expect(page.locator("main")).toHaveAttribute("data-level", "2");
});

test("changes the language here and on the device, and keeps it", async ({ page }) => {
  await openEditor(page, "train");
  const parent = await openParentArea(page);
  await parent.getByRole("button", { name: "Deutsch" }).tap();
  await expect(parent.getByRole("heading", { level: 1 })).toHaveText("Für Eltern");
  await expect
    .poll(() => sentMessages(page))
    .toEqual([{ t: "settings.set", settings: { lang: "de" } }]);
  await expect(page.getByRole("button", { name: "Red train: vorwärts" })).toHaveCount(1);
  await openEditor(page, "train");
  await expect(page.locator(".bricode")).toHaveAttribute("lang", "de");
});

test("shows pages of the project", async ({ page }) => {
  await openEditor(page, "train");
  const parent = await openParentArea(page);
  await parent.getByRole("button", { name: "Example page" }).tap();
  await expect(parent.locator(".bc-page")).toHaveText("toy-railway");
  await emulate(page, { t: "settings", settings: { lang: "de" } });
  await expect(parent.locator(".bc-page")).toHaveText("toy-railway");
  await parent.getByRole("button", { name: "Back" }).tap();
  await expect(parent.locator(".bc-level")).toHaveCount(4);
});

test.describe("reading aloud", () => {
  test.beforeEach(async ({ page }) => {
    // The test browser has no voices. One of these would send the text to a server.
    await page.addInitScript(() => {
      const voices = [
        { lang: "en-US", localService: false, name: "remote" },
        { lang: "en-GB", localService: true, name: "local" },
      ];
      const spoken: string[] = [];
      Object.assign(window, { spoken });
      class Utterance {
        voice?: { name: string };
        lang = "";
        constructor(readonly text: string) {}
      }
      Object.defineProperty(window, "SpeechSynthesisUtterance", { value: Utterance });
      Object.defineProperty(window, "speechSynthesis", {
        value: {
          getVoices: () => voices,
          cancel: () => undefined,
          speak: ({ text, voice }: Utterance) => spoken.push(`${voice?.name}: ${text}`),
        },
      });
    });
  });

  test("says what a tile means, with an installed voice, until switched off", async ({ page }) => {
    const spoken = () => page.evaluate(() => (window as unknown as { spoken: string[] }).spoken);
    await openEditor(page, "train");
    const tile = page.getByRole("button", { name: "Red train: forward" });
    await tile.tap();
    expect(await spoken()).toEqual(["local: forward"]);

    const parent = await openParentArea(page);
    await parent.getByRole("button", { name: "Off", exact: true }).tap();
    await parent.getByRole("button", { name: "Close" }).tap();
    await tile.tap();
    expect(await spoken()).toEqual(["local: forward"]);
  });

  test("stays silent and says why if there is no voice", async ({ page }) => {
    await openEditor(page, "train");
    const parent = await openParentArea(page);
    await expect(parent.getByText("no installed voice")).toHaveCount(0);
    await parent.getByRole("button", { name: "Deutsch" }).tap();
    await expect(parent.getByText("keine Stimme installiert")).toBeVisible();
  });
});

test("an incompatible device shows a picture to children and the reason to adults", async ({
  page,
}) => {
  await openEditor(page, "train");
  await emulate(page, {
    t: "hello",
    v: 2,
    engine: "2.0.0",
    limits: { bytes: 1, rules: 1, steps: 1, depth: 1, variables: 0 },
  });
  await expect(page.locator(".bc-waiting img")).toHaveAttribute("data-icon", "base/help-adult");
  await expect(page.locator(".bc-waiting")).toBeVisible();
  expect(await visibleTexts(page)).toEqual([]);
  const parent = await openParentArea(page);
  await expect(parent.locator("code")).toContainText("version 2");
});

test.describe("speeds", () => {
  const open = async (page: Page) => {
    const parent = await openParentArea(page);
    await parent.getByRole("button", { name: "Set slow, medium and fast" }).tap();
    const row = (symbol: string) => {
      const element = parent.locator(`[data-role="train1"] [data-symbol="${symbol}"]`);
      return {
        value: element.locator("output"),
        less: element.getByRole("button", { name: "slower" }),
        more: element.getByRole("button", { name: "faster" }),
        attempt: element.getByRole("button", { name: "Try" }),
      };
    };
    return { parent, row };
  };

  test("are stored by the device and used by slider and tiles", async ({ page }) => {
    await openEditor(page, "train");
    const { parent, row } = await open(page);
    await expectLargeTargets(parent.locator("button"));
    const slow = row("slow");
    for (let count = 0; count < 3; count++) await slow.less.tap();
    await expect(slow.value).toHaveText("15 %");
    const last = { devices: { train1: { speeds: { slow: 15, medium: 60, fast: 90 } } } };
    await expect
      .poll(async () => (await sentMessages(page)).at(-1))
      .toEqual({ t: "settings.set", settings: last });
    await parent.getByRole("button", { name: "Back" }).tap();
    await parent.getByRole("button", { name: "Close" }).tap();
    await expect(page.locator(".bc-slider input")).toHaveAttribute("min", "15");
    await page.locator('[data-control="motor-symbols"] button').first().tap();
    await expect
      .poll(async () => (await sentMessages(page)).at(-1))
      .toEqual({ t: "do", op: "motor.run", dev: "train1", speed: 15 });
  });

  test("can be tried out while they are changed", async ({ page }) => {
    await openEditor(page, "train");
    const { parent, row } = await open(page);
    const driven = async () =>
      (await sentMessages(page)).flatMap((it) => {
        const { op, speed } = it as { op?: string; speed?: number };
        return op ? [speed ?? op] : [];
      });
    const slow = row("slow");
    await slow.attempt.tap();
    await expect.poll(driven).toEqual([30]);
    await slow.less.tap();
    await expect.poll(driven).toEqual([30, 25]);
    // Another value does not touch the motor.
    await row("fast").less.tap();
    await page.locator(".bc-stop").tap();
    // After a stop a change alone does not start it.
    await slow.less.tap();
    await expect(slow.value).toHaveText("20 %");
    await slow.attempt.tap();
    await expect.poll(driven).toEqual([30, 25, 20]);
    await parent.getByRole("button", { name: "Back" }).tap();
    await expect.poll(driven).toEqual([30, 25, 20, "motor.stop"]);
  });

  test("fall back and say so if the device does not store them", async ({ page }) => {
    await openEditor(page, "train");
    await page.evaluate(() => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      runtime.request = () => Promise.reject(new Error("bad-message"));
    });
    const { parent, row } = await open(page);
    await row("slow").less.tap();
    await expect(parent.locator("p[role=status]")).toHaveText(
      "The device did not store the value.",
    );
    await expect(row("slow").value).toHaveText("30 %");
  });

  test("follow another tablet, without replacing the buttons", async ({ page }) => {
    await openEditor(page, "train");
    const { row } = await open(page);
    const button = await row("slow").less.elementHandle();
    await page.evaluate(() => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      const manifest = structuredClone(runtime.manifest) as Manifest;
      for (const { caps } of manifest.devices) {
        if (caps.motor) caps.motor.speeds = { slow: 10, medium: 50, fast: 70 };
      }
      runtime.emulate({ t: "manifest", manifest });
    });
    await expect(row("slow").value).toHaveText("10 %");
    expect(await button?.evaluate((it) => it.isConnected)).toBe(true);
  });

  test("fit on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 700 });
    await openEditor(page, "train");
    const { parent } = await open(page);
    expect(await parent.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
  });
});

test("nothing about speeds without a motor", async ({ page }) => {
  await openEditor(page, "lights");
  const parent = await openParentArea(page);
  await expect(parent.getByText("Speed")).toHaveCount(0);
});
