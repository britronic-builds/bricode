// Everything in view, whatever the size of the tablet.

import { expect, test, type Page } from "@playwright/test";
import { expectLargeTargets, openEditor } from "./editor-page";

/** Tiles that are cut off by an edge of what surrounds them. */
const cutOff = (page: Page, tiles: string, around: string) =>
  page.evaluate(
    ([tiles, around]) => {
      const area = document.querySelector(around as string)?.getBoundingClientRect();
      if (!area) return ["nothing there"];
      return [...document.querySelectorAll(tiles as string)]
        .filter((it) => {
          const { left, right, top, bottom } = it.getBoundingClientRect();
          return left < area.left || right > area.right || top < area.top || bottom > area.bottom;
        })
        .map((it) => it.getAttribute("aria-label"));
    },
    [tiles, around],
  );

const setLevel = (page: Page, level: number) =>
  page.addInitScript((it) => localStorage.setItem("bricode", JSON.stringify({ level: it })), level);

// A tablet of 10 inches in full screen and with the bars of the browser, others, and upright.
const SIZES = [
  [1280, 800],
  [1280, 640],
  [1024, 768],
  [800, 1280],
] as const;

for (const [width, height] of SIZES) {
  test.describe(`${width}x${height}`, () => {
    test.use({ viewport: { width, height } });

    test("trying out: all tiles of all devices without scrolling", async ({ page }) => {
      await openEditor(page, "railway");
      await expect.poll(() => cutOff(page, ".bc-card, .bc-card button", "main")).toEqual([]);
      await expectLargeTargets(page.locator("button, .bc-slider, .bc-knob"));
    });

    test("chain: a full row, the shelf and the places without scrolling", async ({ page }) => {
      await setLevel(page, 1);
      await openEditor(page, "railway");
      const wait = page.locator(".bc-shelf .bc-tile").first();
      for (let i = 0; i < 30; i++) await wait.tap();
      await expect(page.locator(".bc-chain [data-step]")).toHaveCount(30);
      expect(await cutOff(page, ".bc-chain > *", ".bc-chain")).toEqual([]);
      expect(await cutOff(page, ".bc-shelf .bc-tile", ".bc-lower")).toEqual([]);
      expect(await cutOff(page, ".bc-places > *:not([hidden])", ".bc-places")).toEqual([]);
      await expectLargeTargets(page.locator("button"));
    });

    test("chain: stacks without scrolling", async ({ page }) => {
      await setLevel(page, 1);
      await openEditor(page, "railway");
      const tile = (icon: string) =>
        page.locator(`.bc-shelf .bc-tile:has(> .bc-picture [data-icon$="/${icon}"])`).first();
      await page.locator(".bc-view").tap();
      for (let i = 0; i < 2; i++) {
        for (const icon of ["motor-fwd", "color-red", "sound-horn", "time-short"]) {
          await tile(icon).tap();
        }
      }
      await expect(page.locator(".bc-stack")).toHaveCount(4);
      expect(await cutOff(page, ".bc-chain > *, .bc-stack > *", ".bc-chain")).toEqual([]);
      await expectLargeTargets(page.locator("button"));
    });

    test("when-then: two rows, the shelf and the places without scrolling", async ({ page }) => {
      await setLevel(page, 2);
      await openEditor(page, "railway");
      const wait = page.locator('.bc-shelf .bc-tile[data-step*="wait"]').first();
      for (let i = 0; i < 4; i++) await wait.tap();
      await page.locator(".bc-triggers .bc-tile").last().tap();
      for (let i = 0; i < 4; i++) await wait.tap();
      expect(await cutOff(page, ".bc-line > *", ".bc-rows")).toEqual([]);
      expect(await cutOff(page, ".bc-shelf .bc-tile", ".bc-lower")).toEqual([]);
      expect(await cutOff(page, ".bc-places > *:not([hidden])", ".bc-places")).toEqual([]);
      await expect(() => expectLargeTargets(page.locator("button"))).toPass();
    });

    test("when-then: two rows with stacks without scrolling", async ({ page }) => {
      test.skip(height < 700, "only one row with a stack fits here, the others are scrolled to");
      await setLevel(page, 2);
      await openEditor(page, "railway");
      const tile = (icon: string) =>
        page.locator(`.bc-shelf .bc-tile:has(> .bc-picture [data-icon$="/${icon}"])`).first();
      const row = ["motor-fwd", "color-red", "sound-horn", "time-short", "motor-stop"];
      await page.locator(".bc-view").tap();
      for (const icon of row) await tile(icon).tap();
      await page.locator(".bc-triggers .bc-tile").last().tap();
      for (const icon of row) await tile(icon).tap();
      await expect(page.locator(".bc-stack")).toHaveCount(6);
      expect(await cutOff(page, ".bc-line > *, .bc-stack > *", ".bc-rows")).toEqual([]);
      await expect(() => expectLargeTargets(page.locator("button"))).toPass();
      if (process.env.SHOT) await page.screenshot({ path: `/tmp/st-${width}x${height}.png` });
    });
  });
}

test("turning the tablet arranges everything again", async ({ page }) => {
  await openEditor(page, "railway");
  await page.setViewportSize({ width: 800, height: 1280 });
  await expect.poll(() => cutOff(page, ".bc-card button", "main")).toEqual([]);
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => cutOff(page, ".bc-card button", "main")).toEqual([]);
});
