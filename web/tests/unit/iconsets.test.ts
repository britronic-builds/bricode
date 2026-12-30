import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test, vi } from "vitest";
import {
  BASE_COLORS,
  BRIGHTNESS_SYMBOLS,
  CAPABILITIES,
  DURATION_SYMBOLS,
  OPS,
  SPEED_SYMBOLS,
  TRIGGERS,
  type Manifest,
} from "../../src/core";
import {
  distinguish,
  fetchIconset,
  Icons,
  inlineIconset,
  type IconsetIndex,
  type Picture,
} from "../../src/ui/icons";
import { manifestOf } from "./spec-files";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../iconsets");

function readSet(name: string) {
  const directory = join(root, name);
  const index = JSON.parse(readFileSync(join(directory, "index.json"), "utf8")) as IconsetIndex;
  const files = Object.fromEntries(
    readdirSync(directory)
      .filter((file) => file.endsWith(".svg"))
      .map((file) => [file, readFileSync(join(directory, file), "utf8")]),
  );
  return { index, files, set: inlineIconset(name, index, files) };
}

const names = readdirSync(root, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe.each(names)("icon set %s", (name) => {
  const { index, files } = readSet(name);

  test("index and files belong together", () => {
    const used = new Set(Object.values(index.icons).map(({ file }) => file));
    expect([...used].sort()).toEqual(Object.keys(files).sort());
  });

  test("every picture has a valid name and a text in both languages", () => {
    for (const [icon, { de, en }] of Object.entries(index.icons)) {
      expect(icon).toMatch(/^[a-z][a-z0-9-]{0,39}$/);
      expect(de.trim(), icon).not.toBe("");
      expect(en.trim(), icon).not.toBe("");
    }
  });

  test.each(Object.entries(files))("%s is small, square and self-contained", (_, svg) => {
    expect(svg).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 64 64"/);
    expect(svg).not.toMatch(/<(text|script|image|style|foreignObject|use)\b/);
    expect(svg).not.toMatch(/href|url\(|\son\w+=|NaN|undefined/);
    expect(svg.length).toBeLessThan(2000);
  });
});

/** Steps and triggers whose picture is not simply their name, see iconsets/README.md. */
const OP_ICONS: Record<string, string[]> = {
  "motor.run": ["motor-fwd", "motor-rev"],
  "light.set": ["light"],
  "rgb.set": ["rgb"],
  "sound.play": ["sound"],
  "position.set": ["position"],
  act: ["custom"],
  "stop.all": ["stop"],
};

describe("base set", () => {
  const { index } = readSet("base");

  test("covers the whole core", () => {
    const needed = [
      ...CAPABILITIES,
      ...Object.keys(OPS).flatMap((op) => OP_ICONS[op] ?? [op.replace(".", "-")]),
      ...Object.keys(TRIGGERS).map((type) => `when-${type}`),
      ...BASE_COLORS.map((color) => `color-${color}`),
      "color-none",
      ...SPEED_SYMBOLS.map((symbol) => `speed-${symbol}`),
      ...DURATION_SYMBOLS.map((symbol) => `time-${symbol}`),
      ...BRIGHTNESS_SYMBOLS.map((symbol) => `light-${symbol}`),
      ...[1, 2, 3, 4, 5, 6, "forever"].map((count) => `count-${count}`),
      ...["left", "mid", "right", "up", "down", "open", "closed"].map((name) => `position-${name}`),
      ...[0, 1, 2, 3].map((level) => `level-${level}`),
    ];
    expect(needed.filter((name) => !Object.hasOwn(index.icons, name))).toEqual([]);
  });

  test("tells values apart without colour", () => {
    const { files } = readSet("base");
    const shape = (svg: string) => svg.replaceAll(/#[0-9a-f]{3,6}/g, "");
    for (const kind of [
      "color",
      "speed",
      "light",
      "time",
      "count",
      "position",
      "motor",
      "button",
    ]) {
      const shapes = Object.entries(files)
        .filter(([file]) => file.startsWith(`${kind}-`))
        .map(([, svg]) => shape(svg));
      expect(new Set(shapes).size, kind).toBe(shapes.length);
    }
  });
});

test.each(["train", "station"])("example-train has every picture of %s", (manifest) => {
  const icons = new Icons([readSet("example-train").set, readSet("base").set], "de");
  const mentioned: string[] = [];
  JSON.stringify(manifestOf(manifest), (key, value) => {
    if (key === "icon") mentioned.push(value);
    return value;
  });
  expect(mentioned.length).toBeGreaterThan(5);
  expect(mentioned.filter((name) => !icons.find(name))).toEqual([]);
});

describe("finding pictures", () => {
  const icons = new Icons([readSet("example-train").set, readSet("base").set], "de");
  const base = new Icons([readSet("base").set], "de");
  const device = (caps: object, icon?: string) =>
    ({ role: "x1", caps, ...(icon && { icon }) }) as Manifest["devices"][number];

  test("the project's set comes before the base set, which stays as a fallback", () => {
    const open = icons.position("open", 1, { min: 0, max: 1 });
    expect(open).toMatchObject({ id: "example-train/position-open", text: "Schranke auf" });
    expect(open.next?.id).toBe("base/position-open");
    expect(base.position("open", 1, { min: 0, max: 1 }).id).toBe("base/position-open");
  });

  test("a missing picture becomes that of the first known capability", () => {
    expect(base.device(device({ future: {}, motor: {} }, "train-red")).id).toBe("base/motor");
    expect(base.device(device({ future: {} })).id).toBe("base/custom");
    expect(base.device({ ...device({ motor: {} }), name: "Lok" }).text).toBe("Lok");
  });

  test("unknown names never leave a gap", () => {
    expect(base.named("sound", { name: "moo" })).toMatchObject({ id: "base/note", text: "moo" });
    expect(base.named("button", { name: "red" }).id).toBe("base/button-red");
    const left = base.position("a", 0, { min: 0, max: 10 });
    const right = base.position("b", 10, { min: 0, max: 10 });
    expect(left.id).toBe("drawn/position-a");
    expect(left.src).not.toBe(right.src);
  });

  test("a picture that cannot be loaded always has another one behind it", () => {
    vi.stubGlobal("CSS", { supports: () => true });
    const last = (picture: Picture) => {
      while (picture.next) picture = picture.next;
      return picture.id;
    };
    const index: IconsetIndex = {
      v: 1,
      icons: Object.fromEntries(
        ["x", "color-pink", "position-a"].map((name) => [
          name,
          { file: `${name}.svg`, de: name, en: name },
        ]),
      ),
    };
    const own = new Icons([{ name: "own", index, url: (f) => f }, readSet("base").set], "de");
    expect(last(own.named("custom", { name: "wave", icon: "x" }))).toBe("base/custom");
    expect(last(own.named("sound", { name: "moo", icon: "x" }))).toBe("base/note");
    expect(last(own.device(device({ future: {} }, "x")))).toBe("base/custom");
    expect(last(own.color("pink"))).toBe("drawn/color-pink");
    expect(last(own.position("a", 0, { min: 0, max: 1 }))).toBe("drawn/position-a");
    vi.unstubAllGlobals();
  });

  test("drawn colours get dots, because they differ only in colour", () => {
    vi.stubGlobal("CSS", { supports: () => true });
    const colors = ["red", "pink", "cyan"].map((name) => base.color(name));
    expect(distinguish(colors).map(({ count }) => count)).toEqual([undefined, 1, 2]);
    vi.unstubAllGlobals();
  });

  test("an index that is not usable is refused, a broken entry left out", async () => {
    const fetched = async (data: unknown) => {
      vi.stubGlobal("fetch", async () => Response.json(data));
      const set = await fetchIconset("own", "own");
      vi.unstubAllGlobals();
      return set?.index;
    };
    const good = { file: "a.svg", de: "a", en: "a" };
    for (const data of [null, { v: 1 }, { v: 1, icons: null }, { v: 2, icons: {} }]) {
      expect(await fetched(data)).toBeUndefined();
    }
    expect(await fetched({ v: 1, icons: { good, none: null, half: { file: "b.svg" } } })).toEqual({
      v: 1,
      icons: { good },
    });
  });

  test("pictures that look the same get dots", () => {
    const [bell, note] = [icons.get("custom"), icons.get("note")];
    expect(distinguish([note, bell, note]).map(({ count }) => count)).toEqual([1, undefined, 2]);
  });
});
