import { expect, test, type Page } from "@playwright/test";
import {
  emulate,
  expectLargeTargets,
  openEditor,
  openParentArea,
  sentMessages,
  visibleTexts,
} from "./editor-page";

const swap = (page: Page) => page.locator(".bc-swap");
const level = (page: Page) => page.locator("main");

async function openChain(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem("bricode", '{"level":1}'));
  await openEditor(page, "train");
}

for (const [width, height] of [
  [1280, 800],
  [1024, 768],
  [768, 1024],
] as const) {
  test(`${width}x${height}: one tap to driving by hand, one tap back`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openChain(page);
    await page.locator(".bc-shelf .bc-tile").first().tap();
    const [place, stop] = [
      await swap(page).boundingBox(),
      await page.locator(".bc-stop").boundingBox(),
    ];
    await expect(swap(page).locator("img")).toHaveAttribute("data-icon", "base/level-0");
    const overlaps = () =>
      page.locator(".bc-bar").evaluate((bar) => {
        const boxes = [...bar.querySelectorAll("button, .bc-slider")]
          .filter((it) => it.checkVisibility())
          .map((it) => it.getBoundingClientRect());
        return boxes.some((a, i) =>
          boxes
            .slice(i + 1)
            .some(
              (b) =>
                a.left < b.right - 1 &&
                b.left < a.right - 1 &&
                a.top < b.bottom - 1 &&
                b.top < a.bottom - 1,
            ),
        );
      });
    expect(await overlaps()).toBe(false);

    await swap(page).tap();
    await expect(level(page)).toHaveAttribute("data-level", "0");
    await expect(page.locator(".bc-card .bc-slider").first()).toBeInViewport({ ratio: 1 });
    await expect(swap(page).locator("img")).toHaveAttribute("data-icon", "base/level-1");
    // Both stay under the finger.
    await expect.poll(() => swap(page).boundingBox()).toEqual(place);
    expect(await page.locator(".bc-stop").boundingBox()).toEqual(stop);
    expect(await overlaps()).toBe(false);
    await expectLargeTargets(page.locator(".bc-bar button"));
    expect(await visibleTexts(page)).toEqual([]);

    await swap(page).tap();
    await expect(level(page)).toHaveAttribute("data-level", "1");
    await expect(page.locator(".bc-chain [data-step]")).toHaveCount(1);
    // It is no setting: other tablets keep what they show.
    const types = (await sentMessages(page)).map((it) => (it as { t: string }).t);
    expect(types).not.toContain("settings.set");
  });
}

test("the chain goes on after the change, until a hand takes the motor", async ({ page }) => {
  await openChain(page);
  await page.locator(".bc-shelf .bc-tile").first().tap();
  await page.locator(".bc-start").tap();
  await expect(page.locator(".bc-start")).toHaveAttribute("aria-pressed", "true");
  await swap(page).tap();
  const types = async () => (await sentMessages(page)).map((it) => (it as { t: string }).t);
  await page.locator('[data-control="sound"] button').first().tap();
  await expect.poll(types).toEqual(["program.run", "do"]);
  await page.getByRole("button", { name: "Red train: forward" }).tap();
  await expect.poll(types).toEqual(["program.run", "do", "program.stop", "do"]);
  await expect(page.getByRole("button", { name: "Red train: forward" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  // Driving goes on behind the chain.
  await swap(page).tap();
  await expect(page.locator(".bc-drive .bc-tile[aria-pressed=true]").first()).toBeVisible();
  expect(await types()).toHaveLength(4);
});

test("is only there above level 0, and ends when adults choose a level", async ({ page }) => {
  await openEditor(page, "train");
  await expect(swap(page)).toBeHidden();
  await emulate(page, { t: "settings", settings: { level: 1 } });
  await swap(page).tap();
  await expect(level(page)).toHaveAttribute("data-level", "0");
  const parent = await openParentArea(page);
  await expect(parent.locator('[data-level="1"]')).toHaveAttribute("aria-pressed", "true");
  await expect(swap(page)).toHaveJSProperty("inert", true);
  await parent.locator('[data-level="0"]').tap();
  await expect(swap(page)).toBeHidden();
  await parent.locator('[data-level="1"]').tap();
  await expect(level(page)).toHaveAttribute("data-level", "1");
});
