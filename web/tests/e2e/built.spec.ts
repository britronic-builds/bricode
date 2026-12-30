import { readFileSync } from "node:fs";
import { expect, test, type Page, type WebSocketRoute } from "@playwright/test";
import { visibleTexts } from "./editor-page";

// The built package as a device serves it, with a WebSocket played by the test.

const { messages } = JSON.parse(
  readFileSync(new URL("../../../spec/examples/api/session.json", import.meta.url), "utf8"),
) as { messages: { message: Record<string, unknown> }[] };
const greeting = messages.slice(0, 4).map(({ message }) => message);

test("connects to the device, switches things, and comes back after a loss", async ({ page }) => {
  const received: Record<string, unknown>[] = [];
  let socket: WebSocketRoute | undefined;
  let connections = 0;
  await page.routeWebSocket(/\/ws$/, (route) => {
    socket = route;
    connections++;
    route.onMessage((text) => {
      const message = JSON.parse(String(text));
      received.push(message);
      if (message.id !== undefined) route.send(JSON.stringify({ t: "ok", id: message.id }));
    });
    for (const message of greeting) route.send(JSON.stringify(message));
  });
  await page.goto("/");

  const train = page.locator('[data-role="train1"]');
  await expect(train.locator(".bc-device img")).toHaveAttribute(
    "data-icon",
    "example-train/train-red",
  );
  await train.locator('[data-control="motor-direction"] button').nth(2).tap();
  await page.locator(".bc-stop").tap();
  await expect
    .poll(() => received.map(({ id: _, ...message }) => message))
    .toEqual([
      { t: "settings.get" },
      { t: "do", op: "motor.run", dev: "train1", speed: 30 },
      { t: "stop" },
    ]);

  await socket?.close();
  await expect(page.locator(".bc-waiting")).toBeVisible();
  await expect(page.locator(".bc-waiting img")).toHaveAttribute("data-icon", "base/connecting");
  await expect(page.locator(".bc-waiting")).toBeHidden({ timeout: 5000 });
  expect(connections).toBe(2);
  expect(await visibleTexts(page)).toEqual([]);
});

test("steps in for pictures the device does not deliver", async ({ page }) => {
  await page.route("**/example-train/signal.svg", (route) => route.fulfill({ status: 404 }));
  await page.routeWebSocket(/\/ws$/, (route) => {
    for (const message of greeting) route.send(JSON.stringify(message));
  });
  await page.goto("/");
  await expect(page.locator('[data-icon="example-train/train-red"]')).toBeVisible();
  await expect(page.locator('[data-role="lamp1"] .bc-device img')).toHaveAttribute(
    "data-icon",
    "base/rgb",
  );
});

test("shows general pictures if the whole icon set is missing", async ({ page }) => {
  await page.route("**/iconsets/**", (route) => route.fulfill({ status: 404 }));
  await page.routeWebSocket(/\/ws$/, (route) => {
    for (const message of greeting) route.send(JSON.stringify(message));
  });
  await page.goto("/");
  await expect(page.locator('[data-role="train1"] .bc-device img')).toHaveAttribute(
    "data-icon",
    "base/motor",
  );
});

test("asks nobody but the device", async ({ page, baseURL }) => {
  const elsewhere: string[] = [];
  page.on("request", (request) => {
    const url = request.url();
    if (!url.startsWith(baseURL ?? "") && !url.startsWith("data:")) elsewhere.push(url);
  });
  await page.goto("/");
  await expect(page.locator(".bc-waiting img")).toHaveAttribute("data-icon", "base/connecting");
  expect(elsewhere).toEqual([]);
});

test("hides the old devices until the icon set of a new manifest is there", async ({ page }) => {
  let deliver: (() => void) | undefined;
  const held = new Promise<void>((resolve) => (deliver = resolve));
  await page.route("**/iconsets/other/index.json", async (route) => {
    await held;
    await route.fulfill({ status: 404 });
  });
  let socket: WebSocketRoute | undefined;
  await page.routeWebSocket(/\/ws$/, (route) => {
    socket = route;
    for (const message of greeting) route.send(JSON.stringify(message));
  });
  await page.goto("/");
  await expect(page.locator(".bc-waiting")).toBeHidden();
  const next = structuredClone(greeting.find(({ t }) => t === "manifest")) as {
    manifest: { project: { iconset?: string } };
  };
  next.manifest.project.iconset = "other";
  socket?.send(JSON.stringify(next));
  await expect(page.locator(".bc-waiting")).toBeVisible();
  await expect(page.locator("main")).toHaveAttribute("inert");
  deliver?.();
  await expect(page.locator(".bc-waiting")).toBeHidden();
  await expect(page.locator("main")).not.toHaveAttribute("inert");
});

test("brings a name and a picture for the home screen", async ({ page, request }) => {
  await page.goto("/");
  const address = await page.locator('link[rel="manifest"]').evaluate((it) => {
    return (it as HTMLLinkElement).href;
  });
  const app = await (await request.get(address)).json();
  expect(new URL(app.start_url, address).pathname).toBe("/");
  for (const { src, sizes } of app.icons as { src: string; sizes: string }[]) {
    const size = await page.evaluate(async (url) => {
      const picture = new Image();
      picture.src = url;
      await picture.decode();
      return `${picture.naturalWidth}x${picture.naturalHeight}`;
    }, new URL(src, address).href);
    expect(size).toBe(sizes);
  }
  const touchIcon = page.locator('link[rel="apple-touch-icon"]');
  await expect(touchIcon).toHaveAttribute("href", `./${app.icons[0].src}`);
});

test.describe("full screen", () => {
  const isFull = (page: Page) => page.evaluate(() => document.fullscreenElement !== null);

  test.beforeEach(async ({ page }) => {
    await page.routeWebSocket(/\/ws$/, (route) => {
      for (const message of greeting) route.send(JSON.stringify(message));
    });
  });

  test("comes with a tap if opened from the home screen, also a second time", async ({ page }) => {
    await page.goto("/?app");
    expect(await isFull(page)).toBe(false);
    await page.locator(".bc-stop").tap();
    await expect.poll(() => isFull(page)).toBe(true);
    await page.evaluate(() => document.exitFullscreen());
    await expect.poll(() => isFull(page)).toBe(false);
    await page.locator(".bc-stop").tap();
    await expect.poll(() => isFull(page)).toBe(true);
  });

  test("stays away in a browser tab", async ({ page }) => {
    await page.goto("/");
    await page.locator(".bc-stop").tap();
    await page.waitForTimeout(300);
    expect(await isFull(page)).toBe(false);
  });

  test("stays away on an iPad, which shows no bar anyway", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
    });
    await page.goto("/?app");
    await page.locator(".bc-stop").tap();
    await page.waitForTimeout(300);
    expect(await isFull(page)).toBe(false);
  });
});
