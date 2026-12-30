import { manifest as matchesSchema } from "./generated/validators";
import { Problem } from "./problem";
import type { ErrorCode, Manifest } from "./types";

/** The range of a position. */
type Range = { min: number; max: number };
type Positions = Range & { positions: Record<string, number | undefined> };

/** Checks a manifest against the schema and the rules in spec/README.md. Throws a Problem. */
export function checkManifest(data: unknown): Manifest {
  if (typeof data === "object" && data !== null && "v" in data && data.v !== 1) {
    throw new Problem("bad-version", { field: "v" }, `manifest version ${String(data.v)}`);
  }
  if (!matchesSchema(data)) {
    const [error] = matchesSchema.errors ?? [];
    throw new Problem("bad-field", {}, `${error?.instancePath || "/"} ${error?.message ?? ""}`);
  }
  const manifest = data as Manifest;
  const roles = new Set<string>();
  manifest.devices.forEach((device, index) => {
    const fail = (code: ErrorCode, field: string, message: string): never => {
      throw new Problem(code, { device: index, field }, `${device.role}: ${message}`);
    };
    const unique = (list: { name: string }[] | undefined, field: string) => {
      const names = new Set<string>();
      for (const { name } of list ?? []) {
        if (names.has(name)) fail("duplicate-name", field, `"${name}" is listed twice`);
        names.add(name);
      }
    };
    const checkRange = ({ min, max }: Range, field: string) => {
      if (min >= max) fail("out-of-range", field, `min ${min} is not below max ${max}`);
    };
    const checkPositions = (item: Positions, field: string) => {
      checkRange(item, field);
      for (const [name, value = item.min] of Object.entries(item.positions)) {
        if (value < item.min || value > item.max) {
          fail("out-of-range", field, `position ${name} (${value}) is out of range`);
        }
      }
    };

    if (roles.has(device.role)) fail("duplicate-name", "role", "the role is used twice");
    roles.add(device.role);

    const { position, sound, buttons, custom, "distance-sensor": sensor } = device.caps;
    if (position) {
      checkPositions(position, "position");
      if (position.safe !== undefined && !Object.hasOwn(position.positions, position.safe)) {
        fail("unknown-value", "position", `safe position "${position.safe}" is not in positions`);
      }
    }
    if (sensor) {
      for (const value of Object.values(sensor.values)) {
        if (value) checkRange(value, "distance-sensor");
      }
      const { min, max } = sensor.values.distance as Range;
      const { near, far = near } = sensor;
      if (near < min || far > max) {
        fail("out-of-range", "distance-sensor", `near and far must be between ${min} and ${max}`);
      }
      if (far < near) fail("out-of-range", "distance-sensor", `far ${far} is below near ${near}`);
    }
    unique(sound?.sounds, "sound");
    unique(buttons?.buttons, "buttons");
    unique(custom?.actions, "custom");
    unique(custom?.events, "custom");
    for (const { params = [], until } of custom?.actions ?? []) {
      if (until !== undefined && !custom?.events?.some(({ name }) => name === until)) {
        fail("unknown-value", "custom", `the device has no event "${until}"`);
      }
      unique(params, "custom");
      for (const param of params) if (param.type === "position") checkPositions(param, "custom");
    }
  });
  return manifest;
}
