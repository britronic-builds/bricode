// Checks programs and computes their level. Same rules, codes and locations as the engine,
// see spec/README.md. Nothing is executed here.

import { Problem } from "./problem";
import type {
  Capability,
  Device,
  ImmediateAction,
  Level,
  Location,
  Manifest,
  Param,
  Program,
  SpeedSymbol,
} from "./types";
import { DURATION_SYMBOLS, levelsOf, LIMITS, speedsOf } from "./values";

type Node = Record<string, unknown>;
type Caps = Device["caps"];
type Place = Location & { path?: number[] };
interface Element {
  level: Level;
  cap?: Capability;
}

/** Level and capability of every step. */
export const OPS: Readonly<Record<string, Element>> = {
  "motor.run": { cap: "motor", level: 1 },
  "motor.stop": { cap: "motor", level: 1 },
  wait: { level: 1 },
  "light.set": { cap: "light", level: 1 },
  "rgb.set": { cap: "rgb", level: 1 },
  "sound.play": { cap: "sound", level: 1 },
  act: { cap: "custom", level: 1 },
  repeat: { level: 1 },
  "wait.until": { level: 2 },
  "position.set": { cap: "position", level: 2 },
  "stop.all": { level: 2 },
  if: { level: 3 },
  "var.set": { level: 3 },
  "var.change": { level: 3 },
  send: { level: 3 },
};

/** Level and capability of every trigger. */
export const TRIGGERS: Readonly<Record<string, Element>> = {
  start: { level: 1 },
  color: { cap: "color-sensor", level: 2 },
  near: { cap: "distance-sensor", level: 2 },
  far: { cap: "distance-sensor", level: 2 },
  button: { cap: "buttons", level: 2 },
  event: { cap: "custom", level: 2 },
  timer: { level: 3 },
  message: { level: 3 },
};

const FUNCTIONS = ["add", "sub", "mul", "div", "eq", "ne", "lt", "le", "gt", "ge", "and", "or"];

const isObject = (value: unknown): value is Node =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.length > 0 && [...value].length <= max;
const show = (value: unknown) => (value === undefined ? "nothing" : JSON.stringify(value));
const names = (list: { name: string }[] | undefined) => (list ?? []).map((entry) => entry.name);

interface AmountRules {
  symbols: readonly string[];
  min: number;
  max: number;
  integer?: boolean;
  expressions?: boolean;
}

/** Walks through a program or an action and throws a Problem at the first mistake. Along the way it notes the highest level that anything in it needs. */
class ProgramChecker {
  reached: { level: Level; at: Location } = { level: 1, at: {} };
  private steps = 0;
  private readonly variables = new Set<string>();

  /** `immediate`: an action outside a program, which must not contain expressions. */
  constructor(
    private readonly manifest: Manifest,
    private readonly immediate = false,
  ) {}

  /** Checks a whole program. */
  program(program: unknown): void {
    if (!isObject(program)) throw new Problem("bad-field", {}, "a program must be an object");
    if (program.v !== 1) {
      throw new Problem("bad-version", { field: "v" }, `format version ${show(program.v)}`);
    }
    if (program.name !== undefined && !isText(program.name, 40)) {
      throw new Problem(
        "bad-field",
        { field: "name" },
        "name must be a text of 1 to 40 characters",
      );
    }
    if (!Array.isArray(program.rules)) {
      throw new Problem("bad-field", { field: "rules" }, "rules must be a list");
    }
    if (program.rules.length > LIMITS.rules) {
      throw new Problem("too-many-rules", { rule: LIMITS.rules }, `at most ${LIMITS.rules} rules`);
    }
    program.rules.forEach((rule: unknown, index) => {
      const at = { rule: index };
      if (!isObject(rule)) throw new Problem("bad-field", at, "a rule must be an object");
      if (index > 0) this.need(2, at);
      this.trigger(rule.when, { ...at, field: "when" }, false);
      const { mode = "restart" } = rule;
      if (mode !== "restart" && mode !== "ignore" && mode !== "queue") {
        throw new Problem("bad-field", { ...at, field: "mode" }, `unknown mode ${show(mode)}`);
      }
      if (mode !== "restart") this.need(3, { ...at, field: "mode" });
      this.sequence(rule.do, at, "do", [], 1, true);
    });
  }

  /** Checks one step and, for `repeat` and `if`, the steps inside it. */
  step(step: unknown, at: Place, depth: number, alone: boolean): void {
    if (!isObject(step)) throw new Problem("bad-field", at, "a step must be an object");
    const field = (name: string) => ({ ...at, field: name });
    if (typeof step.op !== "string") {
      throw new Problem("bad-field", field("op"), "op is missing");
    }
    const element = Object.hasOwn(OPS, step.op) ? OPS[step.op] : undefined;
    if (!element) throw new Problem("unknown-op", field("op"), `unknown op ${show(step.op)}`);
    if (++this.steps > LIMITS.steps) {
      throw new Problem("too-many-steps", at, `more than ${LIMITS.steps} steps`);
    }
    this.need(element.level, at);
    const caps = element.cap ? this.device(step, element.cap, at, step.name, "actions") : {};
    const path = at.path ?? [];
    switch (step.op) {
      case "motor.run":
        if (step.dir !== undefined && step.dir !== "fwd" && step.dir !== "rev") {
          throw new Problem("bad-field", field("dir"), `dir must be fwd or rev`);
        }
        this.speed(step.speed, field("speed"), caps.motor ?? {}, step.dir === "rev");
        break;
      case "wait":
        this.duration(step.time, field("time"));
        break;
      case "light.set": {
        const symbols = Object.keys(levelsOf(caps.light ?? {}));
        this.amount(step.level, field("level"), { symbols, min: 0, max: 100 });
        break;
      }
      case "rgb.set":
        this.choice(step.color, caps.rgb?.colors, field("color"), "colour");
        break;
      case "sound.play":
        this.choice(step.sound, names(caps.sound?.sounds), field("sound"), "sound");
        break;
      case "position.set":
        if (caps.position) this.position(step.pos, field("pos"), caps.position);
        break;
      case "act": {
        const actions = caps.custom?.actions ?? [];
        this.choice(step.name, names(actions), field("name"), "action");
        const action = actions.find((entry) => entry.name === step.name);
        this.need((action?.level ?? 1) as Level, at);
        // Only a missing value may be replaced: null is not an object.
        this.args(step.args === undefined ? {} : step.args, action?.params ?? [], at);
        break;
      }
      case "repeat": {
        const { count } = step;
        // Level 1 knows only the arrow at the end of the row: 2 to 6 times or forever.
        const few = typeof count === "number" && count >= 2 && count <= 6;
        const arrow = alone && (count === "forever" || few);
        if (!arrow) this.need(2, at);
        if (typeof count !== "number" || !arrow) {
          this.amount(count, field("count"), { symbols: ["forever"], min: 1, max: 99 });
        } else if (!Number.isInteger(count)) {
          throw new Problem("bad-field", field("count"), `count must be a whole number`);
        }
        this.sequence(step.do, at, "do", path, depth + 1, false);
        break;
      }
      case "wait.until":
        this.trigger(step.until, field("until"), true);
        break;
      case "if":
        this.expression(step.cond, field("cond"), 1);
        this.sequence(step.then, at, "then", [...path, 0], depth + 1, false);
        if (step.else !== undefined) {
          this.sequence(step.else, at, "else", [...path, 1], depth + 1, false);
        }
        break;
      case "var.set":
      case "var.change":
        this.variables.add(this.text(step, "name", at));
        this.expression(step.value, field("value"), 1);
        break;
      case "send":
        this.text(step, "name", at);
        break;
      default:
    }
    if (this.variables.size > LIMITS.variables) {
      throw new Problem("too-many-variables", at, `more than ${LIMITS.variables} variables`);
    }
  }

  /** Remembers the first element that needs the highest level. */
  private need(level: Level, at: Location): void {
    if (level > this.reached.level) this.reached = { level, at };
  }

  /** `list`: for custom, whether `name` is an action or an event. */
  private device(
    node: Node,
    cap: Capability,
    at: Place,
    name?: unknown,
    list: "actions" | "events" = "actions",
  ): Caps {
    const offers = ({ caps }: Device) => caps[cap] !== undefined;
    const { devices } = this.manifest;
    if (node.dev !== undefined) {
      const field = { ...at, field: "dev" };
      const found = devices.find((device) => device.role === node.dev);
      if (!found) throw new Problem("unknown-role", field, `no device is called ${show(node.dev)}`);
      if (!offers(found)) {
        throw new Problem("missing-capability", field, `${found.role} has no ${cap}`);
      }
      return found.caps;
    }
    const able = devices.filter(offers);
    if (!able[0]) throw new Problem("missing-capability", at, `no device has ${cap}`);
    // Custom actions and events: the name decides, not the capability alone.
    const matching =
      cap === "custom"
        ? able.filter(({ caps }) => caps.custom?.[list]?.some((entry) => entry.name === name))
        : able;
    if (matching.length > 1) {
      const roles = matching.map((device) => device.role).join(", ");
      throw new Problem("ambiguous-role", at, `dev is missing and several match: ${roles}`);
    }
    return (matching[0] ?? able[0]).caps;
  }

  private choice(
    value: unknown,
    allowed: readonly string[] | undefined,
    at: Place,
    what: string,
  ): void {
    if (typeof value !== "string") {
      throw new Problem("bad-field", at, `${at.field} must be a ${what}, got ${show(value)}`);
    }
    if (!allowed?.includes(value)) {
      throw new Problem("unknown-value", at, `${what} ${show(value)} is not offered`);
    }
  }

  private text(node: Node, field: string, at: Place): string {
    const value = node[field];
    if (!isText(value, 24)) {
      throw new Problem("bad-field", { ...at, field }, `${field} must have 1 to 24 characters`);
    }
    return value;
  }

  /** A symbol, a number in a range (level 2) or an expression (level 3). */
  private amount(value: unknown, at: Place, rules: AmountRules): void {
    const { symbols, min, max, integer = true, expressions = true } = rules;
    if (typeof value === "string") {
      this.choice(value, symbols, at, "symbol");
    } else if (typeof value === "number") {
      if (integer && !Number.isInteger(value)) {
        throw new Problem("bad-field", at, `${at.field} must be a whole number, got ${value}`);
      }
      if (value < min || value > max) {
        throw new Problem("out-of-range", at, `${at.field} must be between ${min} and ${max}`);
      }
      this.need(2, at);
    } else if (expressions && !this.immediate && isObject(value)) {
      this.expression(value, at, 1);
    } else {
      throw new Problem("bad-field", at, `${at.field} has no usable value: ${show(value)}`);
    }
  }

  private speed(
    value: unknown,
    at: Place,
    source: { speeds?: Partial<Record<SpeedSymbol, number>>; reverse?: boolean },
    backwards = false,
  ): void {
    this.amount(value, at, { symbols: Object.keys(speedsOf(source)), min: -100, max: 100 });
    if (isObject(value) || source.reverse) return;
    const negative = typeof value === "number" ? (backwards ? value > 0 : value < 0) : backwards;
    if (negative) {
      const place = backwards ? { ...at, field: "dir" } : at;
      throw new Problem("out-of-range", place, "this motor cannot run backwards");
    }
  }

  private duration(value: unknown, at: Place, expressions = true): void {
    const range = { min: 0.1, max: 3600, integer: false };
    this.amount(value, at, { symbols: DURATION_SYMBOLS, ...range, expressions });
  }

  private position(
    value: unknown,
    at: Place,
    { positions, min, max }: { positions: object; min: number; max: number },
  ): void {
    this.amount(value, at, { symbols: Object.keys(positions), min, max });
  }

  private args(args: unknown, params: Param[], at: Place): void {
    if (!isObject(args)) {
      throw new Problem("bad-field", { ...at, field: "args" }, "args must be an object");
    }
    for (const param of params) {
      const place = { ...at, field: param.name };
      const value = args[param.name];
      if (value === undefined) {
        throw new Problem("bad-field", place, `parameter ${param.name} is missing`);
      }
      switch (param.type) {
        case "speed":
          this.speed(value, place, param);
          break;
        case "time":
          this.duration(value, place);
          break;
        case "color":
          this.choice(value, param.colors, place, "colour");
          break;
        case "position":
          this.position(value, place, param);
          break;
        case "count":
          this.amount(value, place, { symbols: [], min: 1, max: 99 });
      }
    }
  }

  private expression(value: unknown, at: Place, depth: number): void {
    if (typeof value === "number") return;
    if (!isObject(value)) throw new Problem("bad-field", at, `not an expression: ${show(value)}`);
    if (depth > LIMITS.depth) {
      throw new Problem("too-deep", at, `expression is nested deeper than ${LIMITS.depth}`);
    }
    this.need(3, at);
    const kinds = ["val", "var", "is", "fn"].filter((key) => Object.hasOwn(value, key));
    if (kinds.length !== 1) {
      throw new Problem("bad-field", at, "an expression needs exactly one of val, var, is, fn");
    }
    switch (kinds[0]) {
      case "val": {
        const sensor = this.device(value, "distance-sensor", at)["distance-sensor"];
        this.choice(value.val, Object.keys(sensor?.values ?? {}), at, "reading");
        break;
      }
      case "var":
        if (!isText(value.var, 24)) throw new Problem("bad-field", at, "var must be a name");
        this.variables.add(value.var);
        break;
      case "is":
        this.choice(value.is, ["color", "near", "far"], at, "state");
        if (value.is === "color") {
          const { "color-sensor": sensor } = this.device(value, "color-sensor", at);
          this.choice(value.color, sensor?.colors, at, "colour");
        } else {
          this.device(value, "distance-sensor", at);
        }
        break;
      default:
        this.choice(value.fn, ["not", ...FUNCTIONS], at, "function");
        this.expression(value.a, at, depth + 1);
        if (value.fn !== "not") this.expression(value.b, at, depth + 1);
    }
  }

  private trigger(node: unknown, at: Place, waiting: boolean): void {
    if (!isObject(node)) throw new Problem("bad-field", at, `${at.field} must be a trigger`);
    if (typeof node.type !== "string") throw new Problem("bad-field", at, "type is missing");
    const element = Object.hasOwn(TRIGGERS, node.type) ? TRIGGERS[node.type] : undefined;
    if (!element) {
      throw new Problem("unknown-trigger", at, `unknown trigger ${show(node.type)}`);
    }
    if (waiting && (node.type === "start" || node.type === "timer")) {
      throw new Problem("bad-field", at, `wait.until cannot wait for ${node.type}`);
    }
    this.need(element.level, at);
    const caps = element.cap ? this.device(node, element.cap, at, node.name, "events") : {};
    const field = (name: string) => ({ ...at, field: name });
    switch (node.type) {
      case "color":
        this.choice(node.color, caps["color-sensor"]?.colors, field("color"), "colour");
        break;
      case "button":
        this.choice(node.button, names(caps.buttons?.buttons), field("button"), "button");
        break;
      case "event": {
        const events = caps.custom?.events ?? [];
        this.choice(node.name, names(events), field("name"), "event");
        const event = events.find((entry) => entry.name === node.name);
        this.need((event?.level ?? 2) as Level, at);
        break;
      }
      case "timer":
        this.duration(node.every, field("every"), false);
        break;
      case "message":
        this.text(node, "name", at);
        break;
      default:
    }
  }

  private sequence(
    steps: unknown,
    parent: Place,
    field: string,
    path: number[],
    depth: number,
    top: boolean,
  ): void {
    if (!Array.isArray(steps)) {
      throw new Problem("bad-field", { ...parent, field }, `${field} must be a list of steps`);
    }
    steps.forEach((step: unknown, index) => {
      const at: Place = { rule: parent.rule, path: [...path, index] };
      if (depth > LIMITS.depth) {
        throw new Problem("too-deep", at, `steps are nested deeper than ${LIMITS.depth}`);
      }
      this.step(step, at, depth, top && steps.length === 1);
    });
  }
}

/**
 * Checks a program against a valid manifest and returns the level it needs, whatever its
 * field `level` says. Throws a Problem.
 */
export function checkProgram(program: unknown, manifest: Manifest): Level {
  const checker = new ProgramChecker(manifest);
  checker.program(program);
  const { level, at } = checker.reached;
  if (level > manifest.maxLevel) {
    throw new Problem(
      "unsupported-level",
      at,
      `needs level ${level}, the device supports up to ${manifest.maxLevel}`,
    );
  }
  return level;
}

/** Checks a program as text, as it is transferred or stored. */
export function parseProgram(text: string, manifest: Manifest): Program {
  const bytes = new TextEncoder().encode(text).length;
  if (bytes > LIMITS.bytes) {
    throw new Problem("too-large", {}, `${bytes} bytes, at most ${LIMITS.bytes} are allowed`);
  }
  let program: unknown;
  try {
    program = JSON.parse(text);
  } catch {
    throw new Problem("bad-json", {}, "not valid JSON");
  }
  checkProgram(program, manifest);
  return program as Program;
}

const ACTIONS = Object.keys(OPS).filter((op) => OPS[op]?.cap || op === "stop.all");

/** Checks an action for immediate execution (`do` in the runtime API). */
export function checkAction(action: unknown, manifest: Manifest): ImmediateAction {
  if (isObject(action) && typeof action.op === "string" && !ACTIONS.includes(action.op)) {
    throw new Problem("unknown-op", { field: "op" }, `${action.op} is not an immediate action`);
  }
  new ProgramChecker(manifest, true).step(action, {}, 1, false);
  return action as ImmediateAction;
}
