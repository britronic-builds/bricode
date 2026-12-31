import { expect, test, type Page } from "@playwright/test";
import type { Manifest } from "../../src/core";
import type { FakeRuntime } from "../../src/runtime";
import { emulate, expectLargeTargets, openEditor, sentMessages, visibleTexts } from "./editor-page";

/**
 * Per manifest: every device with the pictures of its controls in order, and for every tile
 * the message it has to send. Pictures without a message only show something.
 */
type Tile = [icon: string, message?: Record<string, unknown>];
const run = (dev: string, speed: number, dir?: "rev") => ({
  op: "motor.run",
  dev,
  speed,
  ...(dir && { dir }),
});
const position = (dev: string, pos: string) => ({ op: "position.set", dev, pos });
const color = (dev: string, name: string): Tile => [
  `color-${name}`,
  { op: "rgb.set", dev, color: name },
];

/** The knob, which starts at the slow end, and the tiles below it. */
const speedTiles = (dev: string, slow: number, medium: number, fast: number): Tile[] => [
  ["base/speed-slow"],
  ["base/speed-slow", run(dev, slow)],
  ["base/speed-medium", run(dev, medium)],
  ["base/speed-fast", run(dev, fast)],
];

const EXPECTED: Record<string, Record<string, { picture: string; tiles: Tile[] }>> = {
  train: {
    train1: {
      picture: "example-train/train-red",
      tiles: [
        ["base/motor-rev", run("train1", 30, "rev")],
        ["base/motor-stop", { op: "motor.stop", dev: "train1" }],
        ["base/motor-fwd", run("train1", 30)],
        ...speedTiles("train1", 30, 60, 90),
        ["example-train/sound-horn", { op: "sound.play", dev: "train1", sound: "horn" }],
        ["example-train/sound-bell", { op: "sound.play", dev: "train1", sound: "bell" }],
      ],
    },
    lamp1: {
      picture: "example-train/signal",
      tiles: ["red", "yellow", "green", "blue", "white", "off"]
        .map((name) => color("lamp1", name))
        .map(([icon, message]) => [`base/${icon}`, message]),
    },
    sensor1: { picture: "base/eye", tiles: [["base/color-none"], ["base/when-far"]] },
    gate1: {
      picture: "example-train/gate",
      tiles: [
        ["example-train/position-open", position("gate1", "open")],
        ["example-train/position-closed", position("gate1", "closed")],
        ["example-train/gate-blink", { op: "act", dev: "gate1", name: "blink" }],
        ["example-train/gate-signal", signal("red", "short")],
        ["base/color-red", signal("red", "short")],
        ["base/color-white", signal("white", "short")],
        ["base/time-short", signal("white", "short")],
        ["base/time-medium", signal("white", "medium")],
        ["base/time-long", signal("white", "long")],
      ],
    },
  },
  lights: {
    chain1: {
      picture: "base/light",
      tiles: [
        ["base/light-off", { op: "light.set", dev: "chain1", level: "off" }],
        ["base/light-dim", { op: "light.set", dev: "chain1", level: "dim" }],
        ["base/light-bright", { op: "light.set", dev: "chain1", level: "bright" }],
        ["base/custom", twinkle("slow", 1)],
        ["base/speed-slow", twinkle("slow", 1)],
        ["base/speed-medium", twinkle("medium", 1)],
        ["base/speed-fast", twinkle("fast", 1)],
        ["base/count-1", twinkle("fast", 1)],
        ["base/count-2", twinkle("fast", 2)],
        ["base/count-3", twinkle("fast", 3)],
      ],
    },
    lamp1: {
      picture: "base/lamp",
      tiles: [
        ["base/light-off", { op: "light.set", dev: "lamp1", level: "off" }],
        ["base/light-bright", { op: "light.set", dev: "lamp1", level: "bright" }],
      ],
    },
    star1: {
      picture: "base/rgb",
      tiles: [
        ...["red", "orange", "yellow", "green", "blue", "purple", "white", "off"]
          .map((name) => color("star1", name))
          .map(([icon, message]): Tile => [`base/${icon}`, message]),
        ["drawn/color-pink", { op: "rgb.set", dev: "star1", color: "pink" }],
      ],
    },
    // `panel1` has only buttons of its own: nothing to try out here.
    // Offline: tapping sends nothing.
    speaker1: { picture: "base/sound", tiles: [["base/note"], ["base/note"]] },
  },
  arm: {
    base1: {
      picture: "base/position",
      tiles: [
        ["base/position-left", position("base1", "left")],
        ["base/position-mid", position("base1", "mid")],
        ["base/position-right", position("base1", "right")],
      ],
    },
    elbow1: {
      picture: "base/position",
      tiles: [
        ["base/position-up", position("elbow1", "up")],
        ["base/position-down", position("elbow1", "down")],
      ],
    },
    gripper1: {
      picture: "base/position",
      tiles: [
        ["base/position-open", position("gripper1", "open")],
        ["base/position-closed", position("gripper1", "closed")],
      ],
    },
    belt1: {
      picture: "base/motor",
      tiles: [
        ["base/motor-stop", { op: "motor.stop", dev: "belt1" }],
        ["base/motor-fwd", run("belt1", 20)],
        ...speedTiles("belt1", 20, 40, 60),
      ],
    },
    eye1: { picture: "base/eye", tiles: [["base/when-far"]] },
  },
};

function signal(colorName: string, time: string) {
  return { op: "act", dev: "gate1", name: "signal", args: { color: colorName, time } };
}
function twinkle(speed: string, times: number) {
  return { op: "act", dev: "chain1", name: "twinkle", args: { speed, times } };
}

for (const [manifest, devices] of Object.entries(EXPECTED)) {
  test.describe(manifest, () => {
    test("shows exactly the controls of the manifest", async ({ page }) => {
      await openEditor(page, manifest);
      const shown = await page.locator(".bc-card").evaluateAll((cards) =>
        cards.map((card) => {
          const icons = [...card.querySelectorAll<HTMLElement>("img")]
            .filter((img) => !img.closest(".bc-notice"))
            .map((img) => img.dataset.icon);
          return [(card as HTMLElement).dataset.role, icons];
        }),
      );
      expect(shown).toEqual(
        Object.entries(devices).map(([role, { picture, tiles }]) => [
          role,
          [picture, ...tiles.map(([icon]) => icon)],
        ]),
      );
      const broken = await page
        .locator("img")
        .evaluateAll((images) =>
          (images as HTMLImageElement[])
            .filter((img) => img.checkVisibility() && !(img.complete && img.naturalWidth > 0))
            .map((img) => img.dataset.icon),
        );
      expect(broken).toEqual([]);
    });

    test("every tile sends its message, the stop button sends stop", async ({ page }) => {
      await openEditor(page, manifest);
      const expected: object[] = [];
      for (const [role, { tiles }] of Object.entries(devices)) {
        const buttons = page.locator(`[data-role="${role}"] button`);
        const messages = tiles.flatMap(([, message]) => (message ? [message] : []));
        if (messages.length > 0) await expect(buttons).toHaveCount(messages.length);
        for (const [index, message] of messages.entries()) {
          await buttons.nth(index).tap();
          expected.push({ t: "do", ...message });
          await expect.poll(() => sentMessages(page)).toEqual(expected);
        }
      }
      await page.locator(".bc-stop").tap();
      await expect.poll(() => sentMessages(page)).toEqual([...expected, { t: "stop" }]);
    });

    test("needs no reading and has large targets", async ({ page }) => {
      await openEditor(page, manifest);
      expect(await visibleTexts(page)).toEqual([]);
      await expectLargeTargets(page.locator("button, .bc-slider, .bc-knob"));
      const unnamed = page.locator(
        'button:not([aria-label]), input:not([aria-label]), [role="img"]:not([aria-label])',
      );
      await expect(unnamed).toHaveCount(0);
    });

    test("fits the width, and the stop button does not move", async ({ page }) => {
      await openEditor(page, manifest);
      const main = page.locator("main");
      expect(await main.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
      const before = await page.locator(".bc-stop").boundingBox();
      await main.evaluate((it) => it.scrollTo(0, it.scrollHeight));
      expect(await page.locator(".bc-stop").boundingBox()).toEqual(before);
      await expect(page.locator(".bc-stop")).toBeInViewport({ ratio: 1 });
    });
  });
}

/** Puts the pointer down at `share` of the slider's way; `move` keeps it down. */
async function touchSlider(page: Page, share: number, move = false): Promise<void> {
  const box = await page.locator(".bc-slider").boundingBox();
  const knob = await page.locator(".bc-knob").evaluate((it: HTMLElement) => it.offsetWidth);
  if (!box) throw new Error("no slider");
  const x = box.x + knob / 2 + share * (box.width - knob);
  await page.mouse.move(x, box.y + box.height / 2);
  if (!move) await page.mouse.down();
}
const knobValue = (page: Page) => page.locator(".bc-slider input").inputValue();
const speeds = async (page: Page) =>
  (await sentMessages(page)).map((message) => (message as { speed?: number }).speed);

test.describe("speed slider", () => {
  test("drives while it is moved, without flooding the device", async ({ page }) => {
    await openEditor(page, "train");
    const start = Date.now();
    await touchSlider(page, 0);
    for (let step = 1; step <= 40; step++) await touchSlider(page, step / 40, true);
    await page.mouse.up();
    await expect.poll(async () => (await speeds(page)).at(-1)).toBe(90);
    const sent = await speeds(page);
    expect(sent[0]).toBe(30);
    expect(sent).toEqual([...sent].sort((a, b) => Number(a) - Number(b)));
    expect(sent.length).toBeLessThanOrEqual((Date.now() - start) / 100 + 1);
  });

  test("waits for the answer before it sends the next value", async ({ page }) => {
    await openEditor(page, "train");
    await slowDown(page, 600);
    await touchSlider(page, 0);
    await touchSlider(page, 0.5, true);
    await touchSlider(page, 1, true);
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await speeds(page)).toEqual([30]);
    await expect.poll(() => speeds(page)).toEqual([30, 90]);
  });

  test("a finger on it does not start the motor again after a stop", async ({ page }) => {
    await openEditor(page, "train");
    for (const stop of [
      () => page.evaluate(() => (window as unknown as { runtime: FakeRuntime }).runtime.stop()),
      // Another tablet, or a button on the device.
      () => emulate(page, { t: "state", dev: "train1", key: "motor", value: 0 }),
    ]) {
      await touchSlider(page, 0.4);
      await expect(page.locator('[data-role="train1"] [aria-pressed="true"]')).toHaveCount(1);
      await page.waitForTimeout(200);
      await stop();
      const before = await sentMessages(page);
      await touchSlider(page, 0.9, true);
      await page.mouse.up();
      await page.waitForTimeout(300);
      expect(await sentMessages(page)).toEqual(before);
    }
  });

  test("follows the device, but never under a finger", async ({ page }) => {
    await openEditor(page, "train");
    const report = (value: number) =>
      emulate(page, { t: "state", dev: "train1", key: "motor", value });
    await report(45);
    expect(await knobValue(page)).toBe("45");
    await touchSlider(page, 1);
    await page.waitForTimeout(200);
    await report(50);
    expect(await knobValue(page)).toBe("90");
    await page.mouse.up();
    expect(await knobValue(page)).toBe("90");
    await expect.poll(() => knobValue(page)).toBe("50");
    // Faster than the slider goes.
    await report(100);
    expect(await knobValue(page)).toBe("90");
  });

  test("the tiles move the knob, and light up only at their own value", async ({ page }) => {
    await openEditor(page, "train");
    const tiles = page.locator('[data-control="motor-symbols"] button');
    const lit = page.locator('[data-control="motor-symbols"] [aria-pressed="true"] img');
    await tiles.nth(1).tap();
    expect(await knobValue(page)).toBe("60");
    await expect(lit).toHaveAttribute("data-icon", "base/speed-medium");
    // The device has to report the 60 first, or it would arrive after the 54.
    await expect(page.locator('[data-control="motor-direction"] button').nth(2)).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await emulate(page, { t: "state", dev: "train1", key: "motor", value: 54 });
    await expect(lit).toHaveCount(0);
    await tiles.nth(2).tap();
    await expect.poll(() => speeds(page)).toEqual([60, 90]);
  });

  // Drawing the page again at every step left lines on a tablet (K70).
  test("the knob is a layer of its own and keeps to the slider", async ({ page }) => {
    await openEditor(page, "train");
    const session = await page.context().newCDPSession(page);
    const widths: number[] = [];
    session.on("LayerTree.layerTreeDidChange", ({ layers = [] }) => {
      widths.splice(0, widths.length, ...layers.map(({ width }) => width));
    });
    await session.send("LayerTree.enable");
    const knob = page.locator(".bc-knob");
    const width = await knob.evaluate((it: HTMLElement) => it.offsetWidth);

    const box = await page.locator(".bc-slider").boundingBox();
    await page.locator(".bc-slider input").press("End");
    const end = await knob.boundingBox();
    if (!box || !end) throw new Error("no slider");
    expect(end.x + end.width).toBeCloseTo(box.x + box.width, 0);
    // The browser tells its layers only after something has changed.
    // The layer of the knob includes its outline.
    const small = () => widths.filter((it) => it >= width && it < box.width / 2);
    await expect.poll(small).toHaveLength(1);
  });

  test("works with a keyboard", async ({ page }) => {
    await openEditor(page, "train");
    const input = page.locator(".bc-slider input");
    await input.press("End");
    await expect.poll(() => speeds(page)).toEqual([90]);
    await expect(input).toHaveAttribute("aria-valuetext", "fast");
  });

  /** From now on the device needs this long for every answer. */
  const slowDown = (page: Page, milliseconds: number) =>
    page.evaluate((time) => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      const perform = runtime.perform.bind(runtime);
      runtime.perform = async (action) => {
        await perform(action);
        await new Promise((resolve) => setTimeout(resolve, time));
      };
    }, milliseconds);

  test("a stop also drops the value that waits, even if no speed was reported", async ({
    page,
  }) => {
    await openEditor(page, "train");
    await page.evaluate(() => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      // A device that needs long and did not get around to reporting the speed.
      runtime.perform = (action) => {
        runtime.sent.push({ t: "do", ...action } as never);
        return new Promise((resolve) => setTimeout(resolve, 400));
      };
    });
    await touchSlider(page, 0);
    await touchSlider(page, 1, true);
    await page.mouse.up();
    await emulate(page, { t: "state", dev: "train1", key: "motor", value: 0 });
    await page.waitForTimeout(700);
    expect(await speeds(page)).toEqual([30]);
  });

  test("a new direction drops the value that waits and takes it over", async ({ page }) => {
    await openEditor(page, "train");
    await slowDown(page, 400);
    await touchSlider(page, 0);
    await touchSlider(page, 1, true);
    await page.mouse.up();
    await page.locator('[data-control="motor-direction"] button').first().tap();
    await page.waitForTimeout(700);
    expect(await sentMessages(page)).toEqual([
      { t: "do", ...run("train1", 30) },
      { t: "do", ...run("train1", 90, "rev") },
    ]);
  });

  test("a device that goes offline ends the movement", async ({ page }) => {
    await openEditor(page, "train");
    await touchSlider(page, 0);
    await page.waitForTimeout(200);
    await emulate(page, { t: "state", dev: "train1", key: "online", value: false });
    await touchSlider(page, 1, true);
    await emulate(page, { t: "state", dev: "train1", key: "online", value: true });
    await touchSlider(page, 0.5, true);
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await speeds(page)).toEqual([30]);
  });

  test("a key that is held does not start the motor again after a stop", async ({ page }) => {
    await openEditor(page, "train");
    await page.locator(".bc-slider input").focus();
    await page.keyboard.down("ArrowRight");
    await page.waitForTimeout(200);
    await page.evaluate(() => (window as unknown as { runtime: FakeRuntime }).runtime.stop());
    const before = await sentMessages(page);
    await page.keyboard.down("ArrowRight"); // Repeats, because the key is still down.
    await page.waitForTimeout(300);
    expect(await sentMessages(page)).toEqual(before);
    await page.keyboard.up("ArrowRight");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => sentMessages(page)).toHaveLength(before.length + 1);
  });

  test("sends nothing if the device is offline", async ({ page }) => {
    await openEditor(page, "train");
    await emulate(page, { t: "state", dev: "train1", key: "online", value: false });
    await touchSlider(page, 1);
    await touchSlider(page, 0.5, true);
    await page.mouse.up();
    await expect(page.locator('[data-role="train1"] .bc-notice')).toBeVisible();
    expect(await knobValue(page)).toBe("30");
    expect(await sentMessages(page)).toEqual([]);
  });

  test("is left out if the limit leaves only one speed", async ({ page }) => {
    await openEditor(page, "train");
    await page.evaluate(() => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      const manifest = structuredClone(runtime.manifest) as Manifest;
      for (const { caps } of manifest.devices) if (caps.motor) caps.motor.max = 20;
      runtime.emulate({ t: "manifest", manifest });
    });
    await expect(page.locator(".bc-slider, [data-control=motor-symbols]")).toHaveCount(0);
    await page.locator('[data-role="train1"] button').nth(2).tap();
    await expect.poll(() => speeds(page)).toEqual([20]);
  });
});

test("lights what the device reports", async ({ page }) => {
  await openEditor(page, "train");
  const lit = page.locator('[data-role="train1"] [aria-pressed="true"] img');
  const icons = () => lit.evaluateAll((all) => all.map((img) => (img as HTMLElement).dataset.icon));
  await emulate(page, { t: "state", dev: "train1", key: "motor", value: -60 });
  expect(await icons()).toEqual(["base/motor-rev", "base/speed-medium"]);
  await expect(page.locator(".bc-knob img")).toHaveAttribute("data-icon", "base/speed-medium");
  await touchSlider(page, 1);
  await page.mouse.up();
  await expect(page.locator(".bc-knob img")).toHaveAttribute("data-icon", "base/speed-fast");
  expect(await sentMessages(page)).toEqual([{ t: "do", ...run("train1", 90, "rev") }]);
  await page.locator(".bc-stop").tap();
  await expect.poll(icons).toEqual(["base/motor-stop", "base/speed-fast"]);
  // The next start is as fast as the last one.
  await expect(page.locator(".bc-knob img")).toHaveAttribute("data-icon", "base/speed-fast");
});

test("shows what the sensors see", async ({ page }) => {
  await openEditor(page, "train");
  const seen = page.locator('[data-role="sensor1"] .bc-display img');
  await emulate(page, { t: "state", dev: "sensor1", key: "color", value: "blue" });
  await expect(seen.nth(0)).toHaveAttribute("data-icon", "base/color-blue");
  // near is 4, far is 6: in between nothing changes.
  for (const [distance, icon] of [
    [5, "far"],
    [4, "near"],
    [6, "near"],
    [6.5, "far"],
  ] as const) {
    await emulate(page, { t: "state", dev: "sensor1", key: "distance", value: distance });
    await expect(seen.nth(1)).toHaveAttribute("data-icon", `base/when-${icon}`);
  }
});

test("a device that is offline is pale and answers with a picture", async ({ page }) => {
  await openEditor(page, "lights");
  const card = page.locator('[data-role="speaker1"]');
  await expect(card).toHaveClass(/bc-offline/);
  await expect(card.locator(".bc-notice")).toBeHidden();
  await card.locator("button").first().tap();
  await expect(card.locator(".bc-notice img")).toHaveAttribute("data-icon", "base/offline");
  await expect(card.locator(".bc-notice")).toBeVisible();
  expect(await visibleTexts(page)).toEqual([]);
  expect(await sentMessages(page)).toEqual([]);
  await expect(card.locator(".bc-notice")).toBeHidden();

  await emulate(page, { t: "state", dev: "speaker1", key: "online", value: true });
  await expect(card).not.toHaveClass(/bc-offline/);
  await card.locator("button").first().tap();
  await expect.poll(() => sentMessages(page)).toHaveLength(1);
});

test("the same manifest again brings the cards up to date", async ({ page }) => {
  await openEditor(page, "train");
  const card = page.locator('[data-role="train1"]');
  await emulate(page, { t: "state", dev: "train1", key: "online", value: false });
  await expect(card).toHaveClass(/bc-offline/);
  await page.evaluate(() => {
    const { runtime } = window as unknown as { runtime: FakeRuntime };
    runtime.emulate({ t: "manifest", manifest: runtime.manifest as Manifest });
  });
  await expect(card).not.toHaveClass(/bc-offline/);
});

test("without a usable connection a keyboard reaches only stop and locks", async ({ page }) => {
  await openEditor(page, "train");
  const main = page.locator("main");
  await expect(main).not.toHaveAttribute("inert");
  await page.locator('[data-role="train1"] button').first().focus();
  await emulate(page, {
    t: "hello",
    v: 2,
    engine: "9.0.0",
    limits: { bytes: 16384, rules: 16, steps: 256, depth: 8, variables: 32 },
  });
  await expect(page.locator(".bc-waiting")).toBeVisible();
  await expect(main).toHaveAttribute("inert");
  await page.keyboard.press("Enter");
  expect(await sentMessages(page)).toEqual([]);
});

test("stop works with finger, keyboard and assistive technology, once each", async ({ page }) => {
  await openEditor(page, "train");
  const stop = page.locator(".bc-stop");
  const expected: object[] = [];
  for (const act of [
    () => stop.tap(),
    () => stop.press("Enter"),
    () => stop.press(" "),
    () => stop.evaluate((it: HTMLElement) => it.click()),
  ]) {
    await act();
    expected.push({ t: "stop" });
    await expect.poll(() => sentMessages(page)).toEqual(expected);
  }
});

test("lamps with effects: no color is marked while they show all of them", async ({ page }) => {
  await openEditor(page, "station");
  const red = page.locator('[data-control="rgb"] button').first();
  await emulate(page, { t: "state", dev: "leds1", key: "rgb", value: "red" });
  await expect(red).toHaveAttribute("aria-pressed", "true");
  await page.locator('[data-action="rainbow"]').tap();
  expect(await sentMessages(page)).toContainEqual({
    t: "do",
    op: "act",
    dev: "leds1",
    name: "rainbow",
  });
  await emulate(page, { t: "state", dev: "leds1", key: "rgb", value: "none" });
  await expect(red).toHaveAttribute("aria-pressed", "false");
});
