// Defaults and limits of the contracts, see docs/device-manifest.md and docs/program-format.md.

import type {
  BrightnessSymbol,
  Capability,
  Device,
  DurationSymbol,
  LightCap,
  Manifest,
  SpeedSymbol,
} from "./types";

export const LIMITS = { bytes: 16384, rules: 16, steps: 256, depth: 8, variables: 32 } as const;

export const CAPABILITIES: readonly Capability[] = [
  "motor",
  "light",
  "rgb",
  "sound",
  "position",
  "color-sensor",
  "distance-sensor",
  "buttons",
  "custom",
];

/** Colours every device with colours should know. */
export const BASE_COLORS = [
  "red",
  "orange",
  "yellow",
  "green",
  "blue",
  "purple",
  "white",
  "off",
] as const;

const DEFAULT_SPEEDS = { slow: 30, medium: 60, fast: 90 };
const DEFAULT_LEVELS = { off: 0, dim: 30, bright: 100 };
const DEFAULT_DURATIONS = { short: 1, medium: 3, long: 5 };

export const SPEED_SYMBOLS = Object.keys(DEFAULT_SPEEDS) as SpeedSymbol[];
export const BRIGHTNESS_SYMBOLS = Object.keys(DEFAULT_LEVELS) as BrightnessSymbol[];
export const DURATION_SYMBOLS = Object.keys(DEFAULT_DURATIONS) as DurationSymbol[];

/** Percent per symbol; an existing table replaces the defaults completely. */
export function speedsOf(source: {
  speeds?: Partial<Record<SpeedSymbol, number>>;
}): Partial<Record<SpeedSymbol, number>> {
  return source.speeds ?? DEFAULT_SPEEDS;
}

export function levelsOf(light: LightCap): Partial<Record<BrightnessSymbol, number>> {
  return light.levels ?? DEFAULT_LEVELS;
}

export function durationsOf(manifest: Manifest): Record<DurationSymbol, number> {
  return manifest.durations ?? DEFAULT_DURATIONS;
}

/** The symbols a table offers, always in the order from little to much. */
export function offered<S extends string>(
  symbols: readonly S[],
  table: Partial<Record<S, number>>,
): S[] {
  return symbols.filter((symbol) => table[symbol] !== undefined);
}

/** The known capabilities of a device in the order of the manifest. */
export function capabilitiesOf(device: Device): Capability[] {
  return (Object.keys(device.caps) as Capability[]).filter((cap) => CAPABILITIES.includes(cap));
}
