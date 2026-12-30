// The tiles of levels 1 and 2, made from the manifest. Every kind of tile has a list of
// variants; tapping a tile in the chain goes to the next one.

import {
  BRIGHTNESS_SYMBOLS,
  capabilitiesOf,
  type Condition,
  DURATION_SYMBOLS,
  durationsOf,
  levelsOf,
  offered,
  SPEED_SYMBOLS,
  speedsOf,
  type Device,
  type Manifest,
  type Param,
  type Step,
  type Trigger,
} from "../../core";
import { distinguish, type Icons, type Numbered, type Picture } from "../../ui/icons";

/** How a tile looks. */
export interface Look {
  picture: Numbered;
  /** Small pictures at the lower edge: speed, parameters of an action. */
  values: Numbered[];
}

/** One form of a tile: the step it stands for and how it looks. */
export interface Variant extends Look {
  step: Step;
}

/** One form of the tile that a row of level 2 begins with. */
export interface TriggerVariant extends Look {
  when: Trigger;
}

/** What tiles for steps and for triggers have in common. */
export interface Owned {
  /** Undefined for what needs no device, like waiting. */
  device?: Device;
  /** Picture of the device, if another one has the same tile. */
  owner?: Numbered;
}

/** A trigger with all the forms it can take. */
export interface TriggerKind extends Owned {
  variants: TriggerVariant[];
}

/** A tile of the shelf with all the forms it can take in the chain. */
export interface Kind extends Owned {
  variants: Variant[];
  /** The tile for a step with a number, as a recording has them; undefined if it does not fit. */
  exact?(step: Step): Variant | undefined;
}

/** The kinds of one device, or those that need none. */
export interface Group {
  device?: { role: string; picture: Numbered };
  kinds: Kind[];
}

/** The levels that show tiles. */
export type TileLevel = 1 | 2;

/** All tiles the manifest allows on this level: first waiting, then one group per device. */
export function groupsOf(manifest: Manifest, icons: Icons, level: TileLevel = 1): Group[] {
  const pictures = distinguish(manifest.devices.map((device) => icons.device(device)));
  const durations = durationsOf(manifest);
  const waiting: Kind = {
    exact(step) {
      if (step.op !== "wait" || typeof step.time !== "number") return undefined;
      const time = nearest(DURATION_SYMBOLS, durations, step.time);
      return time && { step, picture: { picture: icons.get(`time-${time}`) }, values: [] };
    },
    variants: DURATION_SYMBOLS.map((time) => ({
      step: { op: "wait", time },
      picture: { picture: icons.get(`time-${time}`) },
      values: [],
    })),
  };
  const groups: Group[] = manifest.devices.map((device, index) => ({
    device: { role: device.role, picture: pictures[index] as Numbered },
    kinds: [
      ...kindsOf(device, icons, level),
      ...(level === 2 ? triggerKindsOf(device, icons).map((kind) => waitUntil(kind, icons)) : []),
    ],
  }));
  const general = [waiting];
  if (level === 2) {
    const stop: Variant = {
      step: { op: "stop.all" },
      picture: { picture: icons.get("stop") },
      values: [],
    };
    general.push({ variants: [stop] });
  }
  // Two trains drive with the same picture: then the tile has to show which one is meant.
  markOwners(
    groups.flatMap(({ kinds }) => kinds),
    ({ variants }) => variants[0]?.step,
    manifest,
    pictures,
  );
  return [{ kinds: general }, ...groups.filter(({ kinds }) => kinds.length > 0)];
}

/** All triggers a row of level 2 can begin with: first the start, then those of the devices. */
export function triggersOf(manifest: Manifest, icons: Icons): TriggerKind[] {
  const pictures = distinguish(manifest.devices.map((device) => icons.device(device)));
  const kinds = manifest.devices.flatMap((device) => triggerKindsOf(device, icons));
  markOwners(kinds, ({ variants }) => variants[0]?.when, manifest, pictures);
  const start: TriggerVariant = {
    when: { type: "start" },
    picture: { picture: icons.get("start") },
    values: [],
  };
  return [{ variants: [start] }, ...kinds];
}

/** Gives tiles the picture of their device if another device has the same tile. */
function markOwners<K extends Owned>(
  kinds: readonly K[],
  contentOf: (kind: K) => object | undefined,
  { devices }: Manifest,
  pictures: readonly Numbered[],
): void {
  const texts = kinds.map((kind) =>
    JSON.stringify(contentOf(kind), (key, value: unknown) => (key === "dev" ? "" : value)),
  );
  kinds.forEach((kind, index) => {
    if (texts.filter((text) => text === texts[index]).length < 2) return;
    const picture = pictures[devices.findIndex(({ role }) => role === kind.device?.role)];
    if (picture) kind.owner = picture;
  });
}

/** The triggers of one device, one kind per capability that reports something. */
function triggerKindsOf(device: Device, icons: Icons): TriggerKind[] {
  const { role: dev, caps } = device;
  const kinds: TriggerKind[] = [];
  const add = (variants: TriggerVariant[]) => {
    if (variants.length > 0) kinds.push({ device, variants });
  };
  for (const cap of capabilitiesOf(device)) {
    if (cap === "color-sensor") {
      const colors = caps["color-sensor"]?.colors ?? [];
      const pictures = distinguish(colors.map((color) => icons.color(color)));
      add(
        colors.map((color, index) => ({
          when: { type: "color", dev, color },
          picture: { picture: icons.get("when-color") },
          values: [pictures[index] as Numbered],
        })),
      );
    } else if (cap === "distance-sensor") {
      add(
        (["near", "far"] as const).map((type) => ({
          when: { type, dev },
          picture: { picture: icons.get(`when-${type}`) },
          values: [],
        })),
      );
    } else if (cap === "buttons") {
      const buttons = caps.buttons?.buttons ?? [];
      const pictures = distinguish(buttons.map((button) => icons.named("button", button)));
      add(
        buttons.map(({ name }, index) => ({
          when: { type: "button", dev, button: name },
          picture: pictures[index] as Numbered,
          values: [],
        })),
      );
    } else if (cap === "custom") {
      const events = (caps.custom?.events ?? []).filter(({ level = 2 }) => level <= 2);
      const pictures = distinguish(events.map((event) => icons.named("custom", event)));
      events.forEach(({ name }, index) =>
        add([
          { when: { type: "event", dev, name }, picture: pictures[index] as Numbered, values: [] },
        ]),
      );
    }
  }
  return kinds;
}

/** The tile that waits in the middle of a row until this trigger fires. */
const waitUntil = ({ device, variants }: TriggerKind, icons: Icons): Kind => ({
  ...(device && { device }),
  variants: variants.map(({ when, picture, values }) => ({
    step: { op: "wait.until", until: when as Condition },
    picture: { picture: icons.get("wait-until") },
    values: [picture, ...values],
  })),
});

/** The tiles of one device, one kind per action it offers. */
function kindsOf(device: Device, icons: Icons, level: TileLevel): Kind[] {
  const { role: dev, caps } = device;
  const kinds: Kind[] = [];
  const add = (variants: Variant[], exact?: Kind["exact"]) => {
    if (variants.length > 0) kinds.push({ device, variants, ...(exact && { exact }) });
  };
  /** One kind whose variants differ in the big picture. */
  const addChoice = (entries: [Step, Picture][]) => {
    const pictures = distinguish(entries.map(([, picture]) => picture));
    add(
      entries.map(([step], index) => ({
        step,
        picture: pictures[index] as Numbered,
        values: [],
      })),
    );
  };
  // Sensors and buttons only report.
  for (const cap of capabilitiesOf(device)) {
    if (cap === "motor" && caps.motor) {
      const table = speedsOf(caps.motor);
      const speeds = offered(SPEED_SYMBOLS, table);
      for (const dir of caps.motor.reverse ? (["rev", "fwd"] as const) : (["fwd"] as const)) {
        add(
          speeds.map((speed) => ({
            step: { op: "motor.run", dev, speed, ...(dir === "rev" && { dir }) },
            picture: { picture: icons.get(`motor-${dir}`) },
            values: speeds.length > 1 ? [{ picture: icons.get(`speed-${speed}`) }] : [],
          })),
          (step) => {
            if (step.op !== "motor.run" || step.dev !== dev || (step.dir ?? "fwd") !== dir) {
              return undefined;
            }
            if (typeof step.speed !== "number" || step.speed <= 0) return undefined;
            const speed = nearest(speeds, table, step.speed);
            return {
              step,
              picture: { picture: icons.get(`motor-${dir}`) },
              values: speed ? [{ picture: icons.get(`speed-${speed}`) }] : [],
            };
          },
        );
      }
      addChoice([[{ op: "motor.stop", dev }, icons.get("motor-stop")]]);
    } else if (cap === "light" && caps.light) {
      // On comes first: that is what a new tile is for.
      const levels = offered(BRIGHTNESS_SYMBOLS, levelsOf(caps.light)).reverse();
      addChoice(
        levels.map((level) => [{ op: "light.set", dev, level }, icons.get(`light-${level}`)]),
      );
    } else if (cap === "rgb" && caps.rgb) {
      addChoice(
        caps.rgb.colors.map((color) => [{ op: "rgb.set", dev, color }, icons.color(color)]),
      );
    } else if (cap === "sound" && caps.sound) {
      addChoice(
        caps.sound.sounds.map((sound) => [
          { op: "sound.play", dev, sound: sound.name },
          icons.named("sound", sound),
        ]),
      );
    } else if (cap === "position" && caps.position && level === 2) {
      const { positions, ...range } = caps.position;
      addChoice(
        Object.entries(positions).map(([pos, value = range.min]) => [
          { op: "position.set", dev, pos },
          icons.position(pos, value, range),
        ]),
      );
    } else if (cap === "custom") {
      // A count is always a number, and a number makes a program level 2.
      const actions = (caps.custom?.actions ?? []).filter(
        ({ level: lowest = 1, params = [] }) =>
          lowest <= level && (level === 2 || params.every(({ type }) => type !== "count")),
      );
      const pictures = distinguish(actions.map((action) => icons.named("custom", action)));
      actions.forEach(({ name, params = [] }, index) => {
        const picture = pictures[index] as Numbered;
        add(
          combinations(params, icons).map((chosen) => ({
            step: {
              op: "act",
              dev,
              name,
              ...(params.length > 0 && {
                args: Object.fromEntries(chosen.map(({ value }, i) => [params[i]?.name, value])),
              }),
            },
            picture,
            values: chosen.map((value) => value.picture),
          })),
        );
      });
    }
  }
  return kinds;
}

/** The counts there are pictures for. */
const COUNTS = [1, 2, 3, 4, 5, 6];

/** One value of a parameter and its picture. */
interface Value {
  value: string | number;
  picture: Numbered;
}

/** All combinations of the parameters; the first one changes with every tap. */
function combinations(params: readonly Param[], icons: Icons): Value[][] {
  let result: Value[][] = [[]];
  for (const param of params) {
    result = valuesOf(param, icons).flatMap((value) => result.map((row) => [...row, value]));
  }
  return result;
}

/** The values a child can choose for one parameter of a custom action. */
function valuesOf(param: Param, icons: Icons): Value[] {
  const entries = ((): [string | number, Picture][] => {
    switch (param.type) {
      case "speed":
        return offered(SPEED_SYMBOLS, speedsOf(param)).map((s) => [s, icons.get(`speed-${s}`)]);
      case "time":
        return DURATION_SYMBOLS.map((s) => [s, icons.get(`time-${s}`)]);
      case "color":
        return param.colors.map((color) => [color, icons.color(color)]);
      case "position":
        return Object.entries(param.positions).map(([name, value = param.min]) => [
          name,
          icons.position(name, value, param),
        ]);
      case "count":
        return COUNTS.map((count) => [count, icons.get(`count-${count}`)]);
    }
  })();
  const pictures = distinguish(entries.map(([, picture]) => picture));
  return entries.map(([value], index) => ({ value, picture: pictures[index] as Numbered }));
}

/** What is read aloud and what a screen reader says. */
export function textOf({ picture, values }: Look): string {
  return [picture, ...values]
    .map(({ picture: { text }, count }) => (count ? `${text} ${count}` : text))
    .join(", ");
}

/** The symbol whose value is closest. */
function nearest<S extends string>(
  symbols: readonly S[],
  table: Partial<Record<S, number>>,
  value: number,
): S | undefined {
  const distance = (symbol: S) => Math.abs((table[symbol] ?? 0) - value);
  const [first] = symbols;
  return first && symbols.reduce((a, b) => (distance(b) < distance(a) ? b : a), first);
}

/**
 * Finds the tile for a step; undefined if the device does not offer it (any more). A step with a
 * number gets a kind of its own: tapping goes on to the usual values and back to the number.
 */
export function findVariant(
  groups: readonly Group[],
  step: unknown,
): { kind: Kind; index: number } | undefined {
  const wanted = JSON.stringify(step);
  for (const { kinds } of groups) {
    for (const kind of kinds) {
      const index = kind.variants.findIndex((variant) => JSON.stringify(variant.step) === wanted);
      if (index >= 0) return { kind, index };
    }
  }
  if (typeof step !== "object" || step === null) return undefined;
  for (const { kinds } of groups) {
    for (const kind of kinds) {
      const exact = kind.exact?.(step as Step);
      if (exact) return { kind: { ...kind, variants: [exact, ...kind.variants] }, index: 0 };
    }
  }
  return undefined;
}

/** Finds the tile for a trigger; undefined if the device does not offer it (any more). */
export function findTrigger(
  kinds: readonly TriggerKind[],
  when: unknown,
): { kind: TriggerKind; index: number } | undefined {
  const wanted = JSON.stringify(when);
  for (const kind of kinds) {
    const index = kind.variants.findIndex((variant) => JSON.stringify(variant.when) === wanted);
    if (index >= 0) return { kind, index };
  }
  return undefined;
}
