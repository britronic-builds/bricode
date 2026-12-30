// The tiles of the picture chain, made from the manifest. Every kind of tile has a list of
// variants; tapping a tile in the chain goes to the next one.

import {
  BRIGHTNESS_SYMBOLS,
  capabilitiesOf,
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
} from "../../core";
import { distinguish, type Icons, type Numbered, type Picture } from "../../ui/icons";

/** One form of a tile: the step it stands for and how it looks. */
export interface Variant {
  step: Step;
  picture: Numbered;
  /** Small pictures at the lower edge: speed, parameters of an action. */
  values: Numbered[];
}

/** A tile of the shelf with all the forms it can take in the chain. */
export interface Kind {
  /** Undefined for waiting, which needs no device. */
  device?: Device;
  /** Picture of the device, if another one has the same tile. */
  owner?: Numbered;
  variants: Variant[];
  /** The tile for a step with a number, as a recording has them; undefined if it does not fit. */
  exact?(step: Step): Variant | undefined;
}

/** The kinds of one device, or those that need none. */
export interface Group {
  device?: { role: string; picture: Numbered };
  kinds: Kind[];
}

/** All tiles the manifest allows: first waiting, then one group per device. */
export function groupsOf(manifest: Manifest, icons: Icons): Group[] {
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
    kinds: kindsOf(device, icons),
  }));
  // Two trains drive with the same picture: then the tile has to show which one is meant.
  const actionOf = ({ variants }: Kind) => JSON.stringify({ ...variants[0]?.step, dev: "" });
  const actions = groups.flatMap(({ kinds }) => kinds.map(actionOf));
  for (const { device, kinds } of groups) {
    for (const kind of kinds) {
      const same = actions.filter((action) => action === actionOf(kind));
      if (device && same.length > 1) kind.owner = device.picture;
    }
  }
  return [{ kinds: [waiting] }, ...groups.filter(({ kinds }) => kinds.length > 0)];
}

/** The tiles of one device, one kind per action it offers. */
function kindsOf(device: Device, icons: Icons): Kind[] {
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
  // `position` begins with level 2, sensors only report.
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
    } else if (cap === "custom") {
      // A count is always a number, and a number makes a program level 2.
      const actions = (caps.custom?.actions ?? []).filter(
        ({ level = 1, params = [] }) => level === 1 && params.every(({ type }) => type !== "count"),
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

/** One value of a parameter and its picture. */
interface Value {
  value: string;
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
  const entries = ((): [string, Picture][] => {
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
        return [];
    }
  })();
  const pictures = distinguish(entries.map(([, picture]) => picture));
  return entries.map(([value], index) => ({ value, picture: pictures[index] as Numbered }));
}

/** What is read aloud and what a screen reader says. */
export function textOf({ picture, values }: Variant): string {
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
