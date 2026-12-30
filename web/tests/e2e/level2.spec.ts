import { expect, test, type Page } from "@playwright/test";
import type { Program, Run } from "../../src/core";
import type { FakeRuntime } from "../../src/runtime";
import {
  center,
  drag,
  emulate,
  expectLargeTargets,
  openEditor,
  sentMessages,
  shelfTile,
  visibleTexts,
} from "./editor-page";

async function openRows(page: Page, manifest = "railway"): Promise<void> {
  await page.addInitScript(() => {
    if (!localStorage.getItem("bricode")) localStorage.setItem("bricode", '{"level":2}');
  });
  await openEditor(page, manifest);
}

const lines = (page: Page) => page.locator(".bc-line");
const head = (page: Page, row: number) => lines(page).nth(row).locator(".bc-when");
const tiles = (page: Page, row: number) => lines(page).nth(row).locator("[data-step]");
const run = (page: Page) => page.locator(".bc-run");

/** The steps of every row. */
const steps = (page: Page) =>
  lines(page).evaluateAll((all) =>
    all.map((row) =>
      [...row.querySelectorAll<HTMLElement>("[data-step]")].map((it) =>
        JSON.parse(it.dataset.step ?? "null"),
      ),
    ),
  );

/** The program that was sent last to be run. */
const lastRun = async (page: Page) =>
  (await sentMessages(page)).filter((it) => "t" in it && it.t === "program.run").at(-1) as
    { data: Program } | undefined;

const stored = (page: Page, id: string) =>
  page.evaluate(
    (it) => (window as unknown as { runtime: FakeRuntime }).runtime.storage.get(it),
    id,
  );

const button = (name: string) => ({ type: "button", dev: "remote1", button: name });
const HORN = { op: "sound.play", dev: "train1", sound: "horn" };
const HALT = { op: "motor.stop", dev: "train1" };
const FORWARD = { op: "motor.run", dev: "train1", speed: "slow" };
const WAIT = { op: "wait", time: "short" };

const running = (...rules: Run["rules"]): Run => ({
  t: "run",
  state: "running",
  rules,
  failed: [],
});

test("the shelf has triggers and waiting for them, without text", async ({ page }) => {
  await openRows(page, "train");
  const icons = (inside: string) =>
    page
      .locator(`${inside} .bc-tile > .bc-picture img`)
      .evaluateAll((all) => all.map((img) => (img as HTMLElement).dataset.icon?.split("/")[1]));
  expect(await icons(".bc-triggers")).toEqual(["start", "when-color", "when-near", "gate-passed"]);
  const all = await icons(".bc-shelf");
  expect(all.filter((it) => it === "wait-until")).toHaveLength(3);
  expect(all).toEqual(expect.arrayContaining(["stop", "position-open"]));
  expect(await visibleTexts(page)).toEqual([]);
  await expectLargeTargets(page.locator("button"));
  await expect(page.locator("button:not([aria-label])")).toHaveCount(0);
});

test("rows with triggers become one program", async ({ page }) => {
  await openRows(page);
  await expect(lines(page)).toHaveCount(1);
  await run(page).tap();
  expect(await sentMessages(page)).toEqual([]);

  // Into the row that is there, then into the one the trigger has made.
  await shelfTile(page, "motor-fwd").tap();
  await shelfTile(page, "remote-a-plus").tap();
  await head(page, 1).tap();
  await shelfTile(page, "sound-horn").tap();
  expect(await steps(page)).toEqual([[FORWARD], [HORN]]);

  await run(page).tap();
  const expected = {
    v: 1,
    level: 2,
    rules: [
      { when: { type: "start" }, do: [FORWARD] },
      { when: button("a-stop"), do: [HORN] },
    ],
  };
  await expect.poll(async () => (await lastRun(page))?.data).toEqual(expected);
  await expect(run(page)).toHaveAttribute("aria-pressed", "true");

  // It is in the place, on the device too, and still there after loading the page again.
  await expect.poll(() => stored(page, "p1")).toEqual(expected);
  await page.reload();
  await expect.poll(() => steps(page)).toEqual([[FORWARD], [HORN]]);
});

test("a tap on a row chooses it, and every row repeats on its own", async ({ page }) => {
  await openRows(page);
  await shelfTile(page, "remote-a-plus").tap();
  await expect(lines(page).nth(1)).toHaveClass(/bc-current/);
  await lines(page).nth(0).locator(".bc-repeat").tap();
  await expect(lines(page).nth(0)).toHaveClass(/bc-current/);
  await shelfTile(page, "time-short").tap();
  await run(page).tap();
  await expect
    .poll(async () => (await lastRun(page))?.data.rules)
    .toEqual([
      { when: { type: "start" }, do: [{ op: "repeat", count: 2, do: [WAIT] }] },
      { when: button("a-plus"), do: [] },
    ]);
});

test("a tile can wait for a trigger in the middle of a row", async ({ page }) => {
  await openRows(page);
  const wait = page.locator('.bc-shelf [data-dev="remote1"][data-step*="wait.until"]');
  await wait.tap();
  await tiles(page, 0).first().tap();
  expect(await steps(page)).toEqual([[{ op: "wait.until", until: button("a-stop") }]]);
  expect(await sentMessages(page)).toEqual([]);
});

test("dragging moves tiles between rows and throws them away", async ({ page }) => {
  await openRows(page);
  await shelfTile(page, "time-short").tap();
  await shelfTile(page, "motor-stop").tap();
  await shelfTile(page, "remote-a-plus").tap();
  await shelfTile(page, "sound-horn").tap();

  const horn = await center(tiles(page, 1).first());
  await drag(page, await center(tiles(page, 0).nth(1)), { x: horn.x - 10, y: horn.y }, async () => {
    await expect(lines(page).nth(1).locator(".bc-gap")).toBeVisible();
    await expect(page.locator(".bc-ghost")).toBeVisible();
  });
  expect(await steps(page)).toEqual([[WAIT], [HALT, HORN]]);

  const shelf = await center(shelfTile(page, "motor-stop"));
  const first = await center(tiles(page, 0).first());
  await drag(page, shelf, { x: first.x + 20, y: first.y });
  expect(await steps(page)).toEqual([
    [WAIT, HALT],
    [HALT, HORN],
  ]);

  await drag(page, await center(tiles(page, 1).nth(1)), shelf, async () => {
    await expect(page.locator(".bc-bin")).toHaveClass(/bc-open/);
  });
  expect(await steps(page)).toEqual([[WAIT, HALT], [HALT]]);
  await expect(page.locator(".bc-gap, .bc-ghost")).toHaveCount(0);
});

test("what happens at the same time can be stacked in every row", async ({ page }) => {
  await openRows(page);
  for (const icon of ["motor-fwd", "sound-horn", "time-short"]) await shelfTile(page, icon).tap();
  await shelfTile(page, "remote-a-plus").tap();
  for (const icon of ["motor-stop", "sound-horn"]) await shelfTile(page, icon).tap();
  const before = await steps(page);
  /** How many tiles the stacks of every row have. */
  const stacks = () =>
    lines(page).evaluateAll((all) =>
      all.map((row) =>
        [...row.querySelectorAll(".bc-stack")].map(
          (stack) => stack.querySelectorAll("[data-step]").length,
        ),
      ),
    );
  expect(await stacks()).toEqual([[], []]);

  await page.locator(".bc-view").tap();
  expect(await stacks()).toEqual([[2, 1], [2]]);
  expect(await steps(page)).toEqual(before);
  expect(await visibleTexts(page)).toEqual([]);

  // From the shelf onto the last tile of the first row: it acts right after the pause.
  const shelf = await center(shelfTile(page, "motor-stop"));
  const wait = await center(tiles(page, 0).nth(2));
  await drag(page, shelf, { x: wait.x + 20, y: wait.y });
  expect(await steps(page)).toEqual([
    [FORWARD, HORN, WAIT, HALT],
    [HALT, HORN],
  ]);
  expect(await stacks()).toEqual([[2, 1, 1], [2]]);

  // The horn of the second row joins that stack.
  const last = await center(tiles(page, 0).nth(3));
  await drag(page, await center(tiles(page, 1).nth(1)), { x: last.x + 10, y: last.y }, async () => {
    await expect(lines(page).nth(0).locator(".bc-stack > .bc-gap")).toBeVisible();
  });
  expect(await steps(page)).toEqual([[FORWARD, HORN, WAIT, HALT, HORN], [HALT]]);
  expect(await stacks()).toEqual([[2, 1, 2], [1]]);

  // The light is right in this view, too, and the tablet remembers it.
  await expect(async () => {
    // The browser makes no click of a tap that comes right after dragging.
    await run(page).tap();
    await expect(run(page)).toHaveAttribute("aria-pressed", "true", { timeout: 500 });
  }).toPass();
  await emulate(page, running({ rule: 0, path: [2] }));
  await expect(tiles(page, 0).nth(2)).toHaveClass(/bc-active/);
  await page.reload();
  await expect.poll(stacks).toEqual([[2, 1, 2], [1]]);
  await page.locator(".bc-view").tap();
  expect(await stacks()).toEqual([[], []]);
});

test("dragging a trigger adds, moves and removes a row", async ({ page }) => {
  await openRows(page);
  await shelfTile(page, "time-short").tap();
  const top = await center(head(page, 0));
  const above = { x: top.x + 200, y: top.y - 40 };
  const trigger = await center(shelfTile(page, "remote-a-plus"));
  await drag(page, trigger, above, async () => {
    await expect(page.locator(".bc-row-gap")).toHaveCount(1);
  });
  expect(await steps(page)).toEqual([[], [WAIT]]);
  await shelfTile(page, "sound-horn").tap();
  expect(await steps(page)).toEqual([[HORN], [WAIT]]);

  await drag(page, await center(head(page, 1)), above);
  expect(await steps(page)).toEqual([[WAIT], [HORN]]);

  await drag(page, await center(head(page, 0)), trigger);
  expect(await steps(page)).toEqual([[HORN]]);
  await expect(page.locator(".bc-row-gap, .bc-ghost, .bc-lifted")).toHaveCount(0);

  // Without any row there would be nothing to put a tile into.
  await drag(page, await center(head(page, 0)), trigger);
  expect(await steps(page)).toEqual([[]]);
  await expect(head(page, 0).locator("img")).toHaveAttribute("data-icon", "base/start");
});

test("shows where every row is and which ones wait", async ({ page }) => {
  await openRows(page);
  await shelfTile(page, "time-short").tap();
  await shelfTile(page, "remote-a-plus").tap();
  for (const icon of ["sound-horn", "time-short", "motor-stop"]) await shelfTile(page, icon).tap();
  await run(page).tap();
  await expect(run(page)).toHaveAttribute("aria-pressed", "true");
  const having = (row: number, name: string) =>
    tiles(page, row).evaluateAll(
      (all, it) => all.flatMap((tile, i) => (tile.classList.contains(it) ? [i] : [])),
      name,
    );

  await emulate(page, running({ rule: 0, path: [0] }));
  expect(await having(0, "bc-active")).toEqual([0]);
  await expect(head(page, 1)).toHaveClass(/bc-waiting-for/);
  await expect(head(page, 0)).not.toHaveClass(/bc-waiting-for/);
  expect(await having(1, "bc-flash")).toEqual([]);

  await emulate(page, running({ rule: 0, path: [0] }, { rule: 1, path: [1] }));
  await expect(head(page, 1)).not.toHaveClass(/bc-waiting-for/);
  expect(await having(1, "bc-active")).toEqual([1]);
  expect(await having(1, "bc-flash")).toEqual([0]);

  await emulate(page, running());
  expect(await having(0, "bc-active")).toEqual([]);
  expect(await having(1, "bc-flash")).toEqual([0, 2]);
  await expect(head(page, 1)).toHaveClass(/bc-waiting-for/);

  await page.locator(".bc-stop").tap();
  await expect(run(page)).toHaveAttribute("aria-pressed", "false");
  await expect(head(page, 1)).not.toHaveClass(/bc-waiting-for/);
});

test("a button pressed on the device shows which row it belongs to", async ({ page }) => {
  await openRows(page);
  await shelfTile(page, "remote-a-plus").tap();
  await shelfTile(page, "remote-a-plus").tap();
  await head(page, 2).tap();
  await emulate(page, { t: "state", dev: "remote1", key: "button", value: "a-stop" });
  await expect(head(page, 2)).toHaveClass(/bc-flash/);
  await expect(head(page, 1)).not.toHaveClass(/bc-flash/);
});

test("which button is meant stays recognizable while the remote control is off", async ({
  page,
}) => {
  await openRows(page);
  await shelfTile(page, "remote-a-plus").tap();
  const sign = head(page, 1).locator(".bc-off");
  await expect(sign).toBeHidden();
  await emulate(page, { t: "state", dev: "remote1", key: "online", value: false });
  await expect(sign).toBeVisible();
  await expect(head(page, 1).locator("> .bc-picture")).toHaveCSS("opacity", "1");
  await expect(head(page, 0).locator(".bc-off")).toHaveCount(0);
  await emulate(page, { t: "state", dev: "remote1", key: "online", value: true });
  await expect(sign).toBeHidden();
});

test("clearing takes all rows away, one more tap brings them back", async ({ page }) => {
  await openRows(page);
  await shelfTile(page, "remote-a-plus").tap();
  await shelfTile(page, "sound-horn").tap();
  const clear = page.locator(".bc-clear");
  await clear.tap();
  expect(await steps(page)).toEqual([[]]);
  await page.waitForTimeout(700);
  await clear.tap();
  expect(await steps(page)).toEqual([[], [HORN]]);
});

test("level 1 starts what was built here, but does not change it", async ({ page }) => {
  await openRows(page);
  await shelfTile(page, "time-short").tap();
  await shelfTile(page, "remote-a-plus").tap();
  await shelfTile(page, "sound-horn").tap();
  await expect.poll(() => stored(page, "p1")).toBeDefined();
  const program = await stored(page, "p1");

  await emulate(page, { t: "settings", settings: { level: 1 } });
  const chain = page.locator(".bc-chain");
  await expect(chain).toHaveClass(/bc-fixed/);
  await expect(chain.locator("[data-step]")).toHaveCount(1);
  await expect(page.locator(".bc-shelf")).toHaveAttribute("inert", "");
  await page.locator(".bc-start").tap();
  await expect.poll(async () => (await lastRun(page))?.data).toEqual(program);
  await expect(page.locator(".bc-start")).toHaveAttribute("aria-pressed", "true");
  await emulate(page, running({ rule: 0, path: [0] }));
  await expect(chain.locator("[data-step]")).toHaveClass(/bc-active/);

  // The other places are free.
  await page.locator(".bc-place").nth(1).tap();
  await expect(chain).not.toHaveClass(/bc-fixed/);
  await shelfTile(page, "time-short").tap();
  await expect(chain.locator("[data-step]")).toHaveCount(1);

  // A chain opens on level 2 as it is.
  await emulate(page, { t: "settings", settings: { level: 2 } });
  await expect.poll(() => steps(page)).toEqual([[WAIT]]);
  expect(await stored(page, "p1")).toEqual(program);
});
