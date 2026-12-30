// Finds the picture for everything a manifest or a program can contain. The project's icon
// set comes first, then the base set, then something drawn here: there is never a tile
// without a picture. See iconsets/README.md for the names.

import { capabilitiesOf, type Device } from "../core";
import { h } from "./dom";

/** The languages every icon set has texts in. */
export type Lang = "de" | "en";

/** The index file of an icon set: file and spoken text of every picture. */
export interface IconsetIndex {
  v: 1;
  icons: Record<string, { file: string } & Record<Lang, string>>;
}

/** A loaded icon set. */
export interface Iconset {
  name: string;
  index: IconsetIndex;
  /** Address of a file of the set. */
  url(file: string): string;
}

/** A picture and what it means. */
export interface Picture {
  /** "<set>/<name>", or "drawn/<name>" if no set has a picture. */
  id: string;
  src: string;
  /** What is read aloud. */
  text: string;
  /** To take if the file cannot be loaded. */
  next?: Picture;
  /** Pictures with the same value differ only in colour. */
  look?: string;
}

/** What is needed to choose one of several pictures: `count` dots if two look the same. */
export interface Numbered {
  picture: Picture;
  count?: number;
}

/** SVG text as an address an image can load. */
const svgUrl = (svg: string) => `data:image/svg+xml,${encodeURIComponent(svg)}`;

/** An icon set whose files are part of the code. `files`: SVG text by file name. */
export function inlineIconset(
  name: string,
  index: IconsetIndex,
  files: Record<string, string>,
): Iconset {
  return { name, index, url: (file) => svgUrl(files[file] ?? "") };
}

/** Loads the index of an icon set from a directory; undefined if there is no usable one. */
export async function fetchIconset(name: string, directory: string): Promise<Iconset | undefined> {
  try {
    const response = await fetch(`${directory}/index.json`);
    if (!response.ok) return undefined;
    const index = usableIndex(await response.json());
    if (!index) return undefined;
    return { name, index, url: (file) => `${directory}/${file}` };
  } catch {
    return undefined;
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Leaves out entries that are not usable, so that other pictures step in for them. */
function usableIndex(data: unknown): IconsetIndex | undefined {
  if (!isObject(data) || data.v !== 1 || !isObject(data.icons)) return undefined;
  const usable = Object.entries(data.icons).filter(
    ([, icon]) =>
      isObject(icon) && [icon.file, icon.de, icon.en].every((text) => typeof text === "string"),
  );
  return { v: 1, icons: Object.fromEntries(usable) as IconsetIndex["icons"] };
}

/** `picture`, and `last` if none of its files can be loaded. */
function orElse(picture: Picture | undefined, last: Picture): Picture {
  if (!picture) return last;
  let end = picture;
  while (end.next) end = end.next;
  end.next = last;
  return picture;
}

/** Looks up pictures in a list of icon sets, in one language. */
export class Icons {
  constructor(
    /** Earlier sets win. */
    private readonly sets: readonly Iconset[],
    readonly lang: Lang,
  ) {}

  /** The picture with the first of these names that any set has. */
  find(...names: (string | undefined)[]): Picture | undefined {
    let first: Picture | undefined;
    let last: Picture | undefined;
    for (const name of names) {
      if (name === undefined) continue;
      for (const { name: set, index, url } of this.sets) {
        if (!Object.hasOwn(index.icons, name)) continue;
        const { file, [this.lang]: text } = index.icons[name] as IconsetIndex["icons"][string];
        const picture = { id: `${set}/${name}`, src: url(file), text };
        if (last) last.next = picture;
        first ??= picture;
        last = picture;
      }
    }
    return first;
  }

  /** A picture of the base set. */
  get(name: string): Picture {
    return this.find(name) ?? drawn(name, "");
  }

  /** The picture of a device: its own, or that of its first capability. */
  device(device: Device): Picture {
    const picture = orElse(this.find(device.icon, ...capabilitiesOf(device)), this.get("custom"));
    return { ...picture, text: device.name ?? picture.text };
  }

  /** The picture of a colour; drawn here if no set has it. */
  color(name: string): Picture {
    const own = drawn(`color-${name}`, blob(name), name);
    return orElse(this.find(`color-${name}`), { ...own, look: "drawn-color" });
  }

  /** `value` between `min` and `max`: decides where the pointer goes if there is no picture. */
  position(name: string, value: number, { min, max }: { min: number; max: number }): Picture {
    const share = (value - min) / (max - min);
    return orElse(this.find(`position-${name}`), drawn(`position-${name}`, dial(share), name));
  }

  /** Sound, button or custom action or event: named in the manifest, maybe with a picture. */
  named(
    kind: "sound" | "button" | "custom",
    { name, icon }: { name: string; icon?: string },
  ): Picture {
    const general = { ...this.get(kind === "sound" ? "note" : kind), text: name };
    return orElse(this.find(icon, `${kind}-${name}`), general);
  }
}

/** What makes two pictures look the same to a child. */
const lookOf = ({ look, src }: Picture) => look ?? src;

/** Adds dots to pictures that would otherwise look the same. */
export function distinguish(pictures: readonly Picture[]): Numbered[] {
  const seen = new Map<string, number>();
  return pictures.map((picture) => {
    const look = lookOf(picture);
    if (pictures.filter((other) => lookOf(other) === look).length < 2) return { picture };
    const count = (seen.get(look) ?? 0) + 1;
    seen.set(look, count);
    return { picture, count };
  });
}

/** The element for a picture. Its meaning belongs into the label of the control around it. */
export function image({ picture, count = 0 }: Numbered): HTMLElement {
  const img = h("img", { alt: "", draggable: "false" });
  const show = (shown: Picture) => {
    img.src = shown.src;
    img.dataset.icon = shown.id;
    img.onerror = shown.next ? () => shown.next && show(shown.next) : null;
  };
  show(picture);
  const element = h("span", { class: "bc-picture" }, img);
  if (count > 0) {
    const dots = Array.from({ length: count }, () => h("i"));
    element.append(h("span", { class: "bc-dots" }, ...dots));
  }
  return element;
}

// Pictures for values no set knows. Same style as iconsets/base/.

const DARK = "#263238";
/** Outline of all colours, as in iconsets/base/color-*.svg. */
const BLOB =
  "M58.2 32.0C59.1 33.8 59.6 36.4 58.8 38.1C58.0 39.8 54.8 40.9 53.2 42.2C51.6 43.5 50.2 44.2 49.3 45.8C48.5 47.5 49.0 50.4 48.0 52.1C47.1 53.8 45.3 55.6 43.5 55.8C41.6 56.1 38.8 54.1 36.9 53.6C35.0 53.0 33.7 52.3 32.0 52.7C30.3 53.0 28.4 55.4 26.6 55.8C24.7 56.2 22.3 56.2 20.9 55.1C19.5 54.0 19.2 50.8 18.3 49.1C17.4 47.5 17.0 46.2 15.5 45.2C13.9 44.2 10.7 44.2 9.0 43.1C7.4 41.9 5.7 39.9 5.6 38.0C5.6 36.2 7.8 33.8 8.6 32.0C9.3 30.2 10.2 28.9 10.1 27.0C10.1 25.1 8.2 22.6 8.3 20.6C8.4 18.6 9.2 16.1 10.7 15.0C12.3 13.9 15.7 14.4 17.7 14.1C19.7 13.7 21.3 13.8 22.7 12.7C24.2 11.7 24.9 8.8 26.5 7.7C28.0 6.7 30.3 5.8 32.0 6.3C33.7 6.8 35.3 9.7 36.8 10.9C38.3 12.1 39.2 13.2 40.9 13.5C42.7 13.8 45.5 12.3 47.4 12.7C49.3 13.1 51.6 14.1 52.5 15.7C53.3 17.2 52.3 20.2 52.5 22.1C52.6 24.1 52.5 25.5 53.4 27.1C54.4 28.8 57.3 30.2 58.2 32.0z";

/** A picture made here from SVG shapes, for values no icon set knows. */
function drawn(name: string, body: string, text = name): Picture {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" fill="none" stroke="${DARK}" ` +
    `stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return { id: `drawn/${name}`, src: svgUrl(svg), text };
}

/** A colour from the manifest that is not in the base set, for example "pink". */
function blob(name: string): string {
  const css = name.replaceAll("-", "");
  const fill = CSS.supports("color", css) ? css : "#fff";
  return `<path fill="${fill}" d="${BLOB}"/>`;
}

/** A dial with the pointer at `share` of the way from left to right. */
function dial(share: number): string {
  const angle = (Math.min(1, Math.max(0, share)) - 0.5) * 2.4;
  const x = (32 + 23 * Math.sin(angle)).toFixed(1);
  const y = (47 - 27 * Math.cos(angle)).toFixed(1);
  const pointer = `<path d="M32 47L${x} ${y}"`;
  return (
    `<path d="M6 47a26 26 0 0 1 52 0z" fill="#e3f2fd"/>` +
    `${pointer} stroke-width="10"/>${pointer} stroke="#1e88e5" stroke-width="4"/>` +
    `<circle cx="${x}" cy="${y}" r="6.5" fill="#fb8c00"/>` +
    `<rect x="16" y="45" width="32" height="12" rx="5" fill="#455a64"/>`
  );
}
