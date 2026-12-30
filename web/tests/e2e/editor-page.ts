import { expect, type Locator, type Page } from "@playwright/test";
import type { FromDevice } from "../../src/core";
import type { FakeRuntime } from "../../src/runtime";

type DevWindow = Window & { runtime: FakeRuntime };

export async function openEditor(page: Page, manifest: string): Promise<void> {
  await page.goto(`/dev.html?manifest=${manifest}`);
  await expect(page.locator(".bc-card, .bc-chain").first()).toBeVisible();
}

const STORAGE = ["program.list", "program.put", "program.get", "program.delete"];

/** What the editor sent, without request ids, the question for settings and stored programs. */
export async function sentMessages(page: Page): Promise<object[]> {
  const sent = await page.evaluate(() => (window as unknown as DevWindow).runtime.sent);
  return sent
    .filter(({ t }) => t !== "settings.get" && !STORAGE.includes(t))
    .map((message) => Object.fromEntries(Object.entries(message).filter(([key]) => key !== "id")));
}

export function emulate(page: Page, message: FromDevice): Promise<void> {
  return page.evaluate(
    (it) => (window as unknown as DevWindow).runtime.emulate(it),
    message as never,
  );
}

/** Texts a child would have to read. The parent area is marked and left out. */
export function visibleTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const texts: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const { parentElement, textContent } = walker.currentNode;
      if (parentElement?.closest("script, style, [data-parent]")) continue;
      if (textContent?.trim()) texts.push(textContent.trim());
    }
    return texts;
  });
}

export async function expectLargeTargets(targets: Locator): Promise<void> {
  const sizes = await targets.evaluateAll((elements) =>
    elements
      .filter((element) => element.checkVisibility())
      .map((element) => {
        const { width, height } = element.getBoundingClientRect();
        return { label: element.getAttribute("aria-label") ?? element.textContent, width, height };
      }),
  );
  expect(sizes.length).toBeGreaterThan(0);
  expect(sizes.filter(({ width, height }) => width < 64 || height < 64)).toEqual([]);
}

/** Holds the given lock buttons with one finger each. */
export async function holdLocks(page: Page, indexes: number[], milliseconds: number) {
  const session = await page.context().newCDPSession(page);
  const touchPoints = [];
  for (const id of indexes) {
    const box = await page.locator(".bc-lock").nth(id).boundingBox();
    if (!box) throw new Error("no lock");
    touchPoints.push({ x: box.x + box.width / 2, y: box.y + box.height / 2, id });
  }
  await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints });
  await page.waitForTimeout(milliseconds);
  await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

export async function openParentArea(page: Page): Promise<Locator> {
  await holdLocks(page, [0, 1], 3200);
  const parent = page.locator("[data-parent]");
  await expect(parent).toBeVisible();
  return parent;
}

/** The tile of the shelf with this big picture. */
export const shelfTile = (page: Page, icon: string) =>
  page.locator(".bc-shelf .bc-tile").filter({
    has: page.locator(`.bc-picture:not(.bc-values *, .bc-who *) > [data-icon$="/${icon}"]`),
  });

export async function center(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error("not visible");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

export type Point = { x: number; y: number };

/** Drags with one finger. `during` runs before the finger is lifted. */
export async function drag(page: Page, from: Point, to: Point, during?: () => Promise<void>) {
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
