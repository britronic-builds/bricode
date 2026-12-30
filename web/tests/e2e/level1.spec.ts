import { expect, test, type Locator, type Page } from "@playwright/test";
import type { Manifest, Run } from "../../src/core";
import type { FakeRuntime } from "../../src/runtime";
import { emulate, expectLargeTargets, openEditor, sentMessages, visibleTexts } from "./editor-page";

async function openChain(page: Page, manifest: string): Promise<void> {
  await page.addInitScript(() => {
    if (!localStorage.getItem("bricode")) localStorage.setItem("bricode", '{"level":1}');
  });
  await openEditor(page, manifest);
}

const flag = (page: Page) => page.locator(".bc-start");
const arrow = (page: Page) => page.locator(".bc-repeat");
const chainTiles = (page: Page) => page.locator(".bc-chain [data-step]");
const shelfTile = (page: Page, icon: string) =>
  page.locator(".bc-shelf .bc-tile").filter({
    has: page.locator(`.bc-picture:not(.bc-values *, .bc-who *) > [data-icon$="/${icon}"]`),
  });

const steps = (page: Page) =>
  chainTiles(page).evaluateAll((tiles) =>
    tiles.map((tile) => JSON.parse((tile as HTMLElement).dataset.step ?? "null")),
  );

async function center(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error("not visible");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

type Point = { x: number; y: number };

/** Drags with one finger. `during` runs before the finger is lifted. */
async function drag(page: Page, from: Point, to: Point, during?: () => Promise<void>) {
  const session = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", point?: Point) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: point ? [{ ...point, id: 1 }] : [],
    });
  await send("touchStart", from);
  for (let i = 1; i <= 8; i++) {
    const at = (a: number, b: number) => a + ((b - a) * i) / 8;
    await send("touchMove", { x: at(from.x, to.x), y: at(from.y, to.y) });
  }
  await during?.();
  await send("touchEnd");
}

const WAIT = { op: "wait", time: "short" };
const FORWARD = { op: "motor.run", dev: "train1", speed: "slow" };
const HALT = { op: "motor.stop", dev: "train1" };
const HORN = { op: "sound.play", dev: "train1", sound: "horn" };

const running = (path: number[]): Run => ({
  t: "run",
  state: "running",
  rules: [{ rule: 0, path }],
  failed: [],
});
const STOPPED: Run = { t: "run", state: "stopped", rules: [], failed: [] };

const SHELVES: Record<string, string[]> = {
  train: [
    "time-short",
    "motor-rev",
    "motor-fwd",
    "motor-stop",
    "sound-horn",
    "color-red",
    "gate-blink",
    "gate-signal",
  ],
  lights: ["time-short", "light-bright", "light-bright", "color-red", "note"],
  arm: ["time-short", "motor-fwd", "motor-stop"],
  station: [
    "time-short",
    "motor-rev",
    "motor-fwd",
    "motor-stop",
    "scene-board",
    "scene-alight",
    "scene-load",
    "scene-unload",
    "color-red",
    "light-blink",
    "leds-pulse",
    "leds-chase",
    "leds-rainbow",
  ],
};

for (const [manifest, expected] of Object.entries(SHELVES)) {
  test(`${manifest}: the shelf offers what the devices can do, without text`, async ({ page }) => {
    await openChain(page, manifest);
    const icons = await page
      .locator(".bc-shelf .bc-tile > .bc-picture img")
      .evaluateAll((all) => all.map((img) => (img as HTMLElement).dataset.icon?.split("/")[1]));
    expect(icons).toEqual(expected);
    expect(await visibleTexts(page)).toEqual([]);
    await expectLargeTargets(page.locator("button"));
    await expect(page.locator("button:not([aria-label])")).toHaveCount(0);
    const main = page.locator("main");
    expect(await main.evaluate((it) => it.scrollWidth - it.clientWidth)).toBe(0);
    expect(await main.evaluate((it) => it.scrollHeight - it.clientHeight)).toBe(0);
  });
}

test("tapping builds a chain, the flag starts it, stop stops it", async ({ page }) => {
  await openChain(page, "train");
  await flag(page).tap();
  expect(await sentMessages(page)).toEqual([]);

  await shelfTile(page, "time-short").tap();
  await shelfTile(page, "sound-horn").tap();
  expect(await steps(page)).toEqual([WAIT, HORN]);
  // What is tapped happens at once; waiting is nothing to see.
  await expect.poll(() => sentMessages(page)).toEqual([{ t: "do", ...HORN }]);

  await flag(page).tap();
  const program = (count?: number | "forever") => {
    const row = [WAIT, HORN];
    const all = count === undefined ? row : [{ op: "repeat", count, do: row }];
    return { v: 1, level: 1, rules: [{ when: { type: "start" }, do: all }] };
  };
  await expect
    .poll(() => sentMessages(page))
    .toEqual([
      { t: "do", ...HORN },
      { t: "program.run", data: program() },
    ]);
  await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
  await page.locator(".bc-stop").tap();
  await expect(flag(page)).toHaveAttribute("aria-pressed", "false");

  await arrow(page).tap();
  await flag(page).tap();
  await expect
    .poll(async () => (await sentMessages(page)).at(-1))
    .toMatchObject({
      data: program(2),
    });
  for (let i = 0; i < 5; i++) await arrow(page).tap();
  await expect(arrow(page)).toHaveAttribute("data-count", "forever");
  await arrow(page).tap();
  await expect(arrow(page)).toHaveAttribute("data-count", "1");
});

test("tapping a tile in the chain goes through its values", async ({ page }) => {
  await openChain(page, "train");
  await shelfTile(page, "gate-signal").tap();
  const tile = chainTiles(page).first();
  const seen = [];
  for (let i = 0; i < 7; i++) {
    const [step] = (await steps(page)) as [{ args: Record<string, string> }];
    seen.push(Object.values(step.args).join(" "));
    await tile.tap();
  }
  expect(seen).toEqual([
    "red short",
    "white short",
    "red medium",
    "white medium",
    "red long",
    "white long",
    "red short",
  ]);
});

test("a motor stops again after it was tried", async ({ page }) => {
  await openChain(page, "train");
  await shelfTile(page, "motor-fwd").tap();
  await chainTiles(page).first().tap();
  const expected = [
    { t: "do", ...FORWARD },
    { t: "do", ...FORWARD, speed: "medium" },
    { t: "do", ...HALT },
  ];
  await expect.poll(() => sentMessages(page)).toEqual(expected);
  await page.waitForTimeout(1200);
  expect(await sentMessages(page)).toEqual(expected);
});

test("starting ends a try first, and a running chain is not disturbed", async ({ page }) => {
  await openChain(page, "train");
  await shelfTile(page, "motor-fwd").tap();
  await flag(page).tap();
  const types = async () => (await sentMessages(page)).map((it) => Object.values(it)[0]);
  await expect.poll(types).toEqual(["do", "do", "program.run"]);
  await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
  await shelfTile(page, "sound-horn").tap();
  await page.waitForTimeout(1200);
  expect(await types()).toEqual(["do", "do", "program.run"]);
});

test("dragging inserts, moves and throws away", async ({ page }) => {
  await openChain(page, "train");
  await shelfTile(page, "time-short").tap();
  await shelfTile(page, "motor-stop").tap();
  const horn = await center(shelfTile(page, "sound-horn"));

  // Between the two tiles; the gap shows the place.
  const second = await center(chainTiles(page).nth(1));
  await drag(page, horn, { x: second.x - 20, y: second.y }, async () => {
    await expect(page.locator(".bc-gap")).toBeVisible();
    await expect(page.locator(".bc-ghost")).toBeVisible();
  });
  expect(await steps(page)).toEqual([WAIT, HORN, HALT]);
  await expect(page.locator(".bc-gap, .bc-ghost")).toHaveCount(0);

  // Next to the row nothing happens.
  await drag(page, horn, { x: horn.x + 60, y: horn.y });
  expect(await steps(page)).toEqual([WAIT, HORN, HALT]);

  // The first tile to the end, over the repeat arrow.
  const end = await center(arrow(page));
  await drag(page, await center(chainTiles(page).nth(0)), end);
  expect(await steps(page)).toEqual([HORN, HALT, WAIT]);

  const bin = page.locator(".bc-bin");
  await expect(bin).toBeHidden();
  await drag(page, await center(chainTiles(page).nth(1)), horn, async () => {
    await expect(bin).toBeVisible();
    await expect(bin).toHaveClass(/bc-open/);
  });
  expect(await steps(page)).toEqual([HORN, WAIT]);
  await expect(bin).toBeHidden();
});

test("what happens at the same time can be shown on top of each other", async ({ page }) => {
  await openChain(page, "train");
  const icons = ["motor-fwd", "color-red", "time-short", "motor-stop"];
  for (const icon of icons) await shelfTile(page, icon).tap();
  const before = await steps(page);
  const stacks = () =>
    page
      .locator(".bc-stack")
      .evaluateAll((all) => all.map((stack) => stack.querySelectorAll("[data-step]").length));
  expect(await stacks()).toEqual([]);

  const view = page.locator(".bc-view");
  await view.tap();
  expect(await stacks()).toEqual([2, 1, 1]);
  expect(await steps(page)).toEqual(before);
  expect(await visibleTexts(page)).toEqual([]);
  // A tile that was just tapped is smaller for a moment.
  await expect(() => expectLargeTargets(page.locator("button"))).toPass();
  const [first, second] = [
    await center(chainTiles(page).nth(0)),
    await center(chainTiles(page).nth(1)),
  ];
  expect(second.x).toBeCloseTo(first.x, 0);
  expect(second.y).toBeGreaterThan(first.y);

  // Onto the last tile: the gap is in its stack, because both act at the same time.
  const horn = await center(shelfTile(page, "sound-horn"));
  const last = await center(chainTiles(page).nth(3));
  await drag(page, horn, { x: last.x + 10, y: last.y }, async () => {
    await expect(page.locator(".bc-stack > .bc-gap")).toBeVisible();
  });
  expect(await steps(page)).toEqual([...before, HORN]);
  expect(await stacks()).toEqual([2, 1, 2]);

  // A second command for the motor cannot act together with the first: a stack of its own.
  const stop = await center(shelfTile(page, "motor-stop"));
  const top = await center(chainTiles(page).nth(0));
  await drag(page, stop, { x: top.x - 10, y: top.y }, async () => {
    await expect(page.locator(".bc-chain > .bc-gap")).toBeVisible();
  });
  expect(await steps(page)).toEqual([HALT, ...before, HORN]);
  expect(await stacks()).toEqual([1, 2, 1, 2]);

  // Out of a stack into the bin.
  await drag(page, await center(chainTiles(page).nth(2)), horn);
  expect(await stacks()).toEqual([1, 1, 1, 2]);

  // The tablet remembers the view, and one tap leads back.
  await page.reload();
  await expect.poll(stacks).toEqual([1, 1, 1, 2]);
  const kept = await steps(page);
  await view.tap();
  expect(await stacks()).toEqual([]);
  expect(await steps(page)).toEqual(kept);
});

test("a new manifest during a drag leaves nothing behind", async ({ page }) => {
  await openChain(page, "train");
  await shelfTile(page, "time-short").tap();
  const from = await center(chainTiles(page).first());
  await drag(page, from, { x: from.x + 100, y: from.y + 20 }, async () => {
    await emulate(page, { t: "settings", settings: { lang: "de" } });
  });
  await expect(page.locator(".bc-ghost")).toHaveCount(0);
  expect(await steps(page)).toEqual([WAIT]);
});

test("lights the tile the device is at, and those it passed", async ({ page }) => {
  await openChain(page, "train");
  for (const icon of ["sound-horn", "time-short", "motor-stop", "time-short"]) {
    await shelfTile(page, icon).tap();
  }
  await arrow(page).tap();
  await flag(page).tap();
  await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
  const having = (name: string) =>
    page
      .locator(".bc-chain > button:not(.bc-start, .bc-record, .bc-clear)")
      .evaluateAll(
        (all, it) => all.flatMap((tile, i) => (tile.classList.contains(it) ? [i] : [])),
        name,
      );
  await emulate(page, running([0, 1]));
  expect(await having("bc-active")).toEqual([1]);
  expect(await having("bc-flash")).toEqual([0]);
  await emulate(page, running([0, 3]));
  expect(await having("bc-active")).toEqual([3]);
  expect(await having("bc-flash")).toEqual([0, 2]);

  // After loading the page again the light is still right.
  await page.reload();
  await expect(chainTiles(page)).toHaveCount(4);
  await emulate(page, running([0, 1]));
  expect(await having("bc-active")).toEqual([1]);

  // A chain that was changed is not the one that runs.
  await chainTiles(page).nth(1).tap();
  expect(await having("bc-active")).toEqual([]);
  await emulate(page, STOPPED);
  await expect(flag(page)).toHaveAttribute("aria-pressed", "false");
});

test("shows the last steps at the end, but not after a stop", async ({ page }) => {
  await openChain(page, "train");
  for (const icon of ["time-short", "time-short", "motor-stop"]) await shelfTile(page, icon).tap();
  const flashed = page.locator(".bc-chain .bc-flash");
  for (const [waits, count] of [
    [[0], 0],
    [[0, 1], 1],
  ] as const) {
    await flag(page).tap();
    await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
    for (const at of waits) await emulate(page, running([at]));
    await emulate(page, STOPPED);
    await expect(flashed).toHaveCount(count);
  }
  await expect(flashed).toHaveAttribute("data-step", JSON.stringify(HALT));
});

test("an action that waits for the child counts as waiting", async ({ page }) => {
  await openChain(page, "station");
  const tiles = ["time-short", "scene-board", "motor-stop"];
  for (const icon of tiles) await shelfTile(page, icon).tap();
  const flashed = page.locator(".bc-chain .bc-flash");
  await flag(page).tap();
  await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
  await emulate(page, running([0]));
  await emulate(page, STOPPED);
  await expect(flashed).toHaveCount(0);
  await flag(page).tap();
  await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
  await emulate(page, running([0]));
  await emulate(page, running([1]));
  await expect(chainTiles(page).nth(1)).toHaveClass(/bc-active/);
  await emulate(page, STOPPED);
  await expect(flashed).toHaveAttribute("data-step", JSON.stringify(HALT));
});

test("keeps the chain, but only tiles the device still has", async ({ page }) => {
  await openChain(page, "train");
  await shelfTile(page, "sound-horn").tap();
  await shelfTile(page, "time-short").tap();
  await arrow(page).tap();
  await page.reload();
  await expect(arrow(page)).toHaveAttribute("data-count", "2");
  expect(await steps(page)).toEqual([HORN, WAIT]);

  await page.evaluate(() => {
    const { runtime } = window as unknown as {
      runtime: { manifest: { devices: { role: string }[] }; emulate(message: object): void };
    };
    const { manifest } = runtime;
    const devices = manifest.devices.filter(({ role }) => role !== "train1");
    runtime.emulate({ t: "manifest", manifest: { ...manifest, devices } });
  });
  await expect.poll(() => steps(page)).toEqual([WAIT]);
  await page.reload();
  await expect.poll(() => steps(page)).toEqual([HORN, WAIT]);
});

test("a full chain takes no more, and everything stays in sight", async ({ page }) => {
  await openChain(page, "train");
  for (let i = 0; i < 32; i++) await shelfTile(page, "motor-fwd").tap();
  await expect(chainTiles(page)).toHaveCount(30);
  await expect(page.locator(".bc-shelf")).toHaveClass(/bc-full/);
  // The tile tapped last still shrinks for a moment; measure it at rest.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expectLargeTargets(page.locator("button"));
  await expect(arrow(page)).toBeInViewport({ ratio: 1 });
  await expect(page.locator(".bc-clear")).toBeInViewport({ ratio: 1 });
  await expect(flag(page)).toBeInViewport({ ratio: 1 });
});

test("keeps to the limits of a small device", async ({ page }) => {
  await openChain(page, "train");
  await page.evaluate(() => {
    const { runtime } = window as unknown as { runtime: FakeRuntime };
    const manifest = runtime.manifest as Manifest;
    runtime.emulate({
      t: "hello",
      v: 1,
      engine: "0.0.1",
      limits: { bytes: 400, rules: 1, steps: 256, depth: 4, variables: 0 },
    });
    runtime.emulate({ t: "manifest", manifest });
  });
  for (let i = 0; i < 12; i++) await shelfTile(page, "motor-fwd").tap();
  const count = await chainTiles(page).count();
  expect(count).toBeGreaterThan(3);
  expect(count).toBeLessThan(8);
});

test("tiles that several devices have show which one is meant", async ({ page }) => {
  await openChain(page, "lights");
  const lights = shelfTile(page, "light-bright");
  await lights.nth(0).tap();
  await lights.nth(1).tap();
  await shelfTile(page, "color-red").tap();
  const owners = await chainTiles(page).evaluateAll((tiles) =>
    tiles.map((tile) => tile.querySelector<HTMLElement>(".bc-who img")?.dataset.icon),
  );
  expect(owners).toEqual(["base/light", "base/lamp", undefined]);
  expect((await steps(page)).map(({ dev }) => dev)).toEqual(["chain1", "lamp1", "star1"]);
});

test("tiles of a device that is offline are pale and are not tried", async ({ page }) => {
  await openChain(page, "lights");
  const sound = shelfTile(page, "note");
  await expect(sound).toHaveClass(/bc-offline/);
  await sound.tap();
  await expect(chainTiles(page).first()).toHaveClass(/bc-offline/);
  expect(await sentMessages(page)).toEqual([]);
});

test("works with a keyboard", async ({ page }) => {
  await openChain(page, "train");
  await shelfTile(page, "time-short").press("Enter");
  await shelfTile(page, "motor-stop").press("Enter");
  await chainTiles(page).first().press("Enter");
  expect(await steps(page)).toEqual([{ op: "wait", time: "medium" }, HALT]);
  await chainTiles(page).first().press("Delete");
  expect(await steps(page)).toEqual([HALT]);
});

test.describe("places", () => {
  const place = (page: Page, number: number) => page.locator(".bc-place").nth(number - 1);
  const stored = (page: Page) =>
    page.evaluate(() => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      return Object.fromEntries(
        [...runtime.storage].map(([id, { rules }]) => [id, rules[0]?.do]),
      ) as Record<string, object[]>;
    });

  test("every place keeps its own chain, on the device by itself", async ({ page }) => {
    await openChain(page, "train");
    await expect(place(page, 1)).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".bc-place.bc-filled")).toHaveCount(0);
    await shelfTile(page, "time-short").tap();
    await expect(place(page, 1)).toHaveClass(/bc-filled/);
    await expect.poll(() => stored(page)).toEqual({ p1: [WAIT] });

    // Changing the place does not wait for the pause.
    await shelfTile(page, "sound-horn").tap();
    await place(page, 3).tap();
    await expect(chainTiles(page)).toHaveCount(0);
    await expect(place(page, 3)).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => stored(page)).toEqual({ p1: [WAIT, HORN] });
    await shelfTile(page, "motor-stop").tap();
    await arrow(page).tap();
    await expect
      .poll(() => stored(page))
      .toEqual({ p1: [WAIT, HORN], p3: [{ op: "repeat", count: 2, do: [HALT] }] });

    await place(page, 1).tap();
    await expect.poll(() => steps(page)).toEqual([WAIT, HORN]);
    await expect(arrow(page)).toHaveAttribute("data-count", "1");
    await expect(page.locator(".bc-place.bc-unsaved")).toHaveCount(0);

    // An empty chain empties the place.
    for (const tile of [WAIT, HORN]) {
      expect(tile).toBeDefined();
      await chainTiles(page).first().press("Delete");
    }
    await expect.poll(async () => Object.keys(await stored(page))).toEqual(["p3"]);
    await expect(place(page, 1)).not.toHaveClass(/bc-filled/);
  });

  test("one tap clears the whole chain, and one brings it back", async ({ page }) => {
    await openChain(page, "train");
    const clear = page.locator(".bc-clear");
    await expect(clear).toBeHidden();
    await shelfTile(page, "time-short").tap();
    await shelfTile(page, "sound-horn").tap();
    await arrow(page).tap();
    const all = { p1: [{ op: "repeat", count: 2, do: [WAIT, HORN] }] };
    await expect.poll(() => stored(page)).toEqual(all);
    await expectLargeTargets(clear);

    // A second tap by accident changes nothing.
    await clear.evaluate((it: HTMLElement) => {
      it.click();
      it.click();
    });
    await expect(chainTiles(page)).toHaveCount(0);
    await expect(arrow(page)).toHaveAttribute("data-count", "1");
    await expect.poll(() => stored(page)).toEqual({});
    await expect(clear.locator('[data-icon$="/undo"]')).toBeVisible();

    // The other places have nothing to bring back.
    await place(page, 2).tap();
    await expect(clear).toBeHidden();
    await page.reload();
    await place(page, 1).tap();
    await clear.tap();
    expect(await steps(page)).toEqual([WAIT, HORN]);
    await expect(arrow(page)).toHaveAttribute("data-count", "2");
    await expect.poll(() => stored(page)).toEqual(all);
    await expect(clear.locator('[data-icon$="/clear"]')).toBeVisible();
  });

  test("shows which one runs, also if it was started at the device", async ({ page }) => {
    await openChain(page, "train");
    for (const icon of ["sound-horn", "time-short"]) await shelfTile(page, icon).tap();
    await expect.poll(async () => Object.keys(await stored(page))).toEqual(["p1"]);
    await emulate(page, { ...running([1]), program: "p1" });
    await expect(place(page, 1)).toHaveClass(/bc-running/);
    await expect(chainTiles(page).nth(1)).toHaveClass(/bc-active/);
    await emulate(page, { ...running([1]), program: "p2" });
    await expect(place(page, 2)).toHaveClass(/bc-running/);
    await expect(page.locator(".bc-active")).toHaveCount(0);
    await emulate(page, STOPPED);
    await expect(page.locator(".bc-running")).toHaveCount(0);
  });

  test("a chain in a place comes from the device", async ({ page }) => {
    await openChain(page, "train");
    await page.evaluate(
      (row) => {
        const { runtime } = window as unknown as { runtime: FakeRuntime };
        const program = { v: 1, rules: [{ when: { type: "start" }, do: row }] };
        runtime.storage.set("p2", program as never);
        runtime.emulate({ t: "programs", programs: [{ program: "p2" }] });
      },
      [HORN, WAIT],
    );
    await expect(place(page, 2)).toHaveClass(/bc-filled/);
    await place(page, 2).tap();
    await expect.poll(() => steps(page)).toEqual([HORN, WAIT]);
  });

  test("a tile that waits for the device is stored and comes back", async ({ page }) => {
    await openChain(page, "station");
    for (const icon of ["time-short", "scene-board"]) await shelfTile(page, icon).tap();
    const chain = [WAIT, { op: "act", dev: "display1", name: "board" }];
    await expect.poll(() => stored(page)).toEqual({ p1: chain });
    await page.evaluate(() => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      runtime.storage.set("p2", structuredClone(runtime.storage.get("p1")) as never);
      runtime.emulate({ t: "programs", programs: [{ program: "p1" }, { program: "p2" }] });
    });
    await place(page, 2).tap();
    await expect.poll(() => steps(page)).toEqual(chain);
    await expect(chainTiles(page).nth(1).locator('[data-icon$="/scene-board"]')).toBeVisible();
  });

  test("steps of a missing device are kept, also while building", async ({ page }) => {
    await openChain(page, "train");
    await shelfTile(page, "sound-horn").tap();
    await shelfTile(page, "time-short").tap();
    await expect.poll(() => stored(page)).toEqual({ p1: [HORN, WAIT] });
    const setDevices = (all: boolean) =>
      page.evaluate((everything) => {
        const it = window as unknown as { runtime: FakeRuntime; former?: Manifest };
        const { runtime } = it;
        it.former ??= structuredClone(runtime.manifest) as Manifest;
        const { devices } = it.former;
        runtime.emulate({
          t: "manifest",
          manifest: {
            ...it.former,
            devices: everything ? devices : devices.filter(({ role }) => role !== "train1"),
          } as Manifest,
        });
      }, all);
    await setDevices(false);
    await expect.poll(() => steps(page)).toEqual([WAIT]);
    await shelfTile(page, "time-short").tap();
    // The device cannot take it now; the place shows that.
    await expect(place(page, 1)).toHaveClass(/bc-unsaved/);
    expect(await stored(page)).toEqual({ p1: [HORN, WAIT] });
    await setDevices(true);
    await expect.poll(() => steps(page)).toEqual([HORN, WAIT, WAIT]);
    await expect.poll(() => stored(page)).toEqual({ p1: [HORN, WAIT, WAIT] });
    await expect(place(page, 1)).not.toHaveClass(/bc-unsaved/);
  });
});

test.describe("driving by hand", () => {
  const drive = (page: Page, icon: string) =>
    page.locator(".bc-drive button").filter({ has: page.locator(`[data-icon$="/${icon}"]`) });

  test("is always beside the stop button, which stays where it is", async ({ page }) => {
    await openChain(page, "train");
    const stop = page.locator(".bc-stop");
    const place = await stop.boundingBox();
    for (const icon of ["motor-rev", "motor-fwd"]) {
      await expect(drive(page, icon)).toBeInViewport({ ratio: 1 });
      const beside = await center(drive(page, icon));
      expect(Math.abs(beside.y - (await center(stop)).y)).toBeLessThan(10);
    }
    await expect(page.locator(".bc-drive .bc-slider")).toBeInViewport({ ratio: 1 });
    await expectLargeTargets(page.locator(".bc-bar button"));
    await drive(page, "motor-fwd").tap();
    await expect
      .poll(() => sentMessages(page))
      .toMatchObject([{ t: "do", op: "motor.run", dev: "train1" }]);
    await expect(drive(page, "motor-fwd")).toHaveAttribute("aria-pressed", "true");
    await emulate(page, { t: "settings", settings: { level: 0 } });
    await expect(page.locator(".bc-drive")).toHaveCount(0);
    expect(await stop.boundingBox()).toEqual(place);
  });

  test("has the sounds of the device instead of tiles for single speeds", async ({ page }) => {
    await openChain(page, "train");
    await expect(page.locator('.bc-drive [data-icon*="/speed-"]:not(.bc-slider *)')).toHaveCount(0);
    for (const icon of ["sound-horn", "sound-bell"]) {
      await expect(drive(page, icon)).toBeInViewport({ ratio: 1 });
    }
    // A horn does not end the chain, and nothing is added to it.
    await shelfTile(page, "time-short").tap();
    await flag(page).tap();
    await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
    await drive(page, "sound-horn").tap();
    await expect.poll(async () => (await sentMessages(page)).at(-1)).toEqual({ t: "do", ...HORN });
    const types = (await sentMessages(page)).map((it) => (it as { t: string }).t);
    expect(types).toEqual(["program.run", "do"]);
    expect(await steps(page)).toEqual([WAIT]);
  });

  test("shows no more sounds than there is room for, and works without any", async ({ page }) => {
    await openChain(page, "train");
    const offer = (count: number) =>
      page.evaluate((count) => {
        const { runtime } = window as unknown as { runtime: FakeRuntime };
        const manifest = structuredClone(runtime.manifest) as Manifest;
        const [train] = manifest.devices as [Manifest["devices"][number]];
        const sounds = Array.from({ length: count }, (_, i) => ({ name: `s${i}` }));
        if (count > 0) train.caps.sound = { sounds: sounds as [{ name: string }] };
        else delete train.caps.sound;
        manifest.devices = [train, { ...structuredClone(train), role: "train2" }];
        runtime.emulate({ t: "manifest", manifest });
      }, count);
    const sounds = page.locator('.bc-drive [data-control="sound"] button');
    await offer(5);
    await expect(sounds).toHaveCount(3);
    // Nothing covers anything else in the bar.
    const boxes = await page
      .locator(".bc-bar button:visible, .bc-bar .bc-slider")
      .evaluateAll((all) => all.map((it) => it.getBoundingClientRect().toJSON() as DOMRect));
    boxes.forEach((a, i) =>
      boxes.slice(i + 1).forEach((b) => {
        const apart =
          a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
        expect(apart, JSON.stringify([a, b])).toBe(true);
      }),
    );
    await offer(0);
    await expect(sounds).toHaveCount(0);
    await expect(drive(page, "motor-fwd")).toBeVisible();
  });

  test("ends the running chain first, once", async ({ page }) => {
    await openChain(page, "train");
    await shelfTile(page, "time-short").tap();
    await flag(page).tap();
    await expect(flag(page)).toHaveAttribute("aria-pressed", "true");
    const slider = await page.locator(".bc-drive .bc-slider").boundingBox();
    if (!slider) throw new Error("no slider");
    const y = slider.y + slider.height / 2;
    // The finger keeps the slider although the end of the chain stops the motor.
    await drag(page, { x: slider.x + 40, y }, { x: slider.x + slider.width - 5, y }, () =>
      page.waitForTimeout(500),
    );
    await expect
      .poll(async () => (await sentMessages(page)).at(-1))
      .toMatchObject({ op: "motor.run", speed: 90 });
    const types = (await sentMessages(page)).map((it) => (it as { t: string }).t);
    expect(types.slice(0, 3)).toEqual(["program.run", "program.stop", "do"]);
    expect(types.filter((t) => t === "program.stop")).toHaveLength(1);
    await expect(flag(page)).toHaveAttribute("aria-pressed", "false");
  });

  test("takes over a motor that is being tried, and building leaves it alone", async ({ page }) => {
    await openChain(page, "train");
    await shelfTile(page, "motor-fwd").tap();
    await drive(page, "motor-rev").tap();
    await expect(drive(page, "motor-rev")).toHaveAttribute("aria-pressed", "true");
    await shelfTile(page, "motor-fwd").tap();
    await shelfTile(page, "motor-stop").tap();
    await page.waitForTimeout(1200);
    expect(await sentMessages(page)).toMatchObject([
      { op: "motor.run" },
      { op: "motor.run", dir: "rev" },
    ]);
  });

  test("does nothing while the device is offline", async ({ page }) => {
    await openChain(page, "train");
    await emulate(page, { t: "state", dev: "train1", key: "online", value: false });
    await drive(page, "motor-fwd").tap({ force: true });
    await drive(page, "sound-horn").tap({ force: true });
    expect(await sentMessages(page)).toEqual([]);
  });

  test("goes on to the next motor if there are several", async ({ page }) => {
    await openChain(page, "train");
    await expect(page.locator(".bc-which")).toHaveCount(0);
    await page.evaluate(() => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      const manifest = structuredClone(runtime.manifest) as Manifest;
      const second = structuredClone(manifest.devices[0]) as Manifest["devices"][number];
      manifest.devices.push({ ...second, role: "train2" });
      runtime.emulate({ t: "manifest", manifest });
    });
    await page.locator(".bc-which").tap();
    await drive(page, "motor-fwd").tap();
    await expect.poll(() => sentMessages(page)).toMatchObject([{ dev: "train2" }]);
  });
});

test.describe("recording", () => {
  const camera = (page: Page) => page.locator(".bc-record");
  const drive = (page: Page, icon: string) =>
    page.locator(`.bc-drive .bc-tile:has([data-icon$="/${icon}"])`);
  const place = (page: Page, number: number) => page.locator(".bc-place").nth(number - 1);
  type Recorded = { op: string; time?: number; speed?: number; dir?: string };
  const recorded = async (page: Page) => (await steps(page)) as Recorded[];

  test("what is driven by hand becomes the chain, with speeds and pauses", async ({ page }) => {
    await openChain(page, "train");
    await camera(page).tap();
    await expect(camera(page)).toHaveAttribute("aria-pressed", "true");
    expect(await visibleTexts(page)).toEqual([]);
    await drive(page, "motor-fwd").tap();
    // The tiles appear while driving.
    await expect(chainTiles(page)).toHaveCount(1);
    await page.waitForTimeout(700);
    await page.locator(".bc-drive .bc-slider input").press("End");
    await page.waitForTimeout(500);
    await drive(page, "sound-horn").tap();
    await page.waitForTimeout(500);
    await drive(page, "motor-rev").tap();
    await page.waitForTimeout(600);
    await camera(page).tap();
    await expect(camera(page)).toHaveAttribute("aria-pressed", "false");

    const all = await recorded(page);
    expect(all.filter(({ op }) => op !== "wait")).toEqual([
      { op: "motor.run", dev: "train1", speed: 30 },
      { op: "motor.run", dev: "train1", speed: 90 },
      HORN,
      { op: "motor.run", dev: "train1", speed: 90, dir: "rev" },
      HALT,
    ]);
    const pauses = all.flatMap(({ time }) => time ?? []);
    expect(pauses).toHaveLength(4);
    for (const time of pauses) expect(time).toBeGreaterThanOrEqual(0.4);
    // The end of the recording stops the train.
    await expect.poll(async () => (await sentMessages(page)).at(-1)).toEqual({ t: "do", ...HALT });

    // It plays back exactly this, and it is still there after loading the page again.
    await flag(page).tap();
    await expect
      .poll(async () => (await sentMessages(page)).at(-1))
      .toEqual({
        t: "program.run",
        data: { v: 1, level: 2, rules: [{ when: { type: "start" }, do: all }] },
      });
    await page.reload();
    await expect.poll(() => steps(page)).toEqual(all);
  });

  test("the stop button and the flag end a recording", async ({ page }) => {
    await openChain(page, "train");
    await camera(page).tap();
    await drive(page, "motor-fwd").tap();
    await page.waitForTimeout(300);
    await page.locator(".bc-stop").tap();
    await expect(camera(page)).toHaveAttribute("aria-pressed", "false");
    expect((await recorded(page)).map(({ op }) => op)).toEqual(["motor.run", "wait", "motor.stop"]);

    await camera(page).tap();
    await drive(page, "motor-rev").tap();
    await page.waitForTimeout(300);
    await flag(page).tap();
    await expect(camera(page)).toHaveAttribute("aria-pressed", "false");
    // Replaced the first recording.
    expect((await recorded(page))[0]).toMatchObject({ dir: "rev" });
    await expect(place(page, 1)).toHaveAttribute("aria-pressed", "true");
    const types = (await sentMessages(page)).map((it) => Object.values(it)[0]);
    expect(types.slice(-2)).toEqual(["do", "program.run"]);
  });

  test("never replaces a chain that was built, and nothing driven changes nothing", async ({
    page,
  }) => {
    await openChain(page, "train");
    await shelfTile(page, "time-short").tap();
    await camera(page).tap();
    await expect(place(page, 2)).toHaveAttribute("aria-pressed", "true");
    await drive(page, "motor-fwd").tap();
    await page.waitForTimeout(400);
    await camera(page).tap();
    const all = await steps(page);
    expect(all).toHaveLength(3);
    await camera(page).tap();
    await camera(page).tap();
    expect(await steps(page)).toEqual(all);
    await place(page, 1).tap();
    await expect.poll(() => steps(page)).toEqual([WAIT]);

    for (let number = 3; number <= 6; number++) {
      await place(page, number).tap();
      await shelfTile(page, "time-short").tap();
    }
    await camera(page).tap();
    await expect(camera(page)).toHaveAttribute("aria-pressed", "false");
    expect(await steps(page)).toEqual([WAIT]);
  });

  test("a recorded tile can be changed to a usual value and back", async ({ page }) => {
    await openChain(page, "train");
    await camera(page).tap();
    await drive(page, "motor-fwd").tap();
    await page.waitForTimeout(400);
    await camera(page).tap();
    const pause = chainTiles(page).nth(1);
    const [, before] = await recorded(page);
    await expect(pause).toHaveClass(/bc-exact/);
    await pause.tap();
    expect((await recorded(page))[1]).toEqual(WAIT);
    await expect(pause).not.toHaveClass(/bc-exact/);
    for (let i = 0; i < 3; i++) await pause.tap();
    expect((await recorded(page))[1]).toEqual(before);
  });

  test("a long recording ends by itself, and every tile stays in sight", async ({ page }) => {
    test.setTimeout(60_000);
    await openChain(page, "train");
    await camera(page).tap();
    for (let i = 0; i < 40; i++) {
      if ((await camera(page).getAttribute("aria-pressed")) === "false") break;
      await drive(page, i % 2 ? "motor-rev" : "motor-fwd").tap();
      await page.waitForTimeout(150);
    }
    await expect(camera(page)).toHaveAttribute("aria-pressed", "false");
    const count = await chainTiles(page).count();
    expect(count).toBeGreaterThan(40);
    expect(count).toBeLessThanOrEqual(48);
    expect((await recorded(page)).at(-1)).toEqual(HALT);
    await expectLargeTargets(page.locator("button"));
    await expect(camera(page)).toBeInViewport({ ratio: 1 });
    await expect(arrow(page)).toBeInViewport({ ratio: 1 });
  });

  test("a device that takes no numbers has no button for it", async ({ page }) => {
    await openChain(page, "train");
    await expect(camera(page)).toBeVisible();
    await page.evaluate(() => {
      const { runtime } = window as unknown as { runtime: FakeRuntime };
      const manifest = runtime.manifest as Manifest;
      runtime.emulate({ t: "manifest", manifest: { ...manifest, maxLevel: 1 } });
    });
    await expect(camera(page)).toHaveCount(0);
  });
});
