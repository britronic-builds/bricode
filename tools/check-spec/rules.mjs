// The rules from spec/README.md that apply to programs and manifests. Every problem has
// the error code and the location an engine has to report. This file checks documents;
// it does not execute programs (there is only one interpreter: the engine).

export const LIMITS = { bytes: 16384, rules: 16, steps: 256, depth: 8, variables: 32 };

const SPEEDS = { slow: 30, medium: 60, fast: 90 };
const LEVELS = { off: 0, dim: 30, bright: 100 };
const DURATIONS = { short: 1, medium: 3, long: 5 };

export class Problem extends Error {
  constructor(code, at, message) {
    super(message);
    this.code = code;
    this.at = at;
  }
}

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const has = (o, key) => isObject(o) && Object.hasOwn(o, key);
const isText = (v, max) => typeof v === "string" && v.length > 0 && [...v].length <= max;
const show = (v) => (v === undefined ? "nothing" : JSON.stringify(v));

// ---------------------------------------------------------------------------- program

const OPS = {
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

const TRIGGERS = {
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

class ProgramChecker {
  /** `immediate`: an action outside a program, which must not contain expressions. */
  constructor(manifest, immediate = false) {
    this.manifest = manifest;
    this.immediate = immediate;
    this.steps = 0;
    this.variables = new Set();
    this.reached = { level: 1, at: undefined };
  }

  /** Remembers the first element that needs the highest level. */
  need(level, at) {
    if (level > this.reached.level) this.reached = { level, at };
  }

  /** `list`: for custom, whether `name` is one of the "actions" or "events". */
  device(node, cap, at, name, list) {
    const offers = (d) => has(d.caps, cap);
    const field = { ...at, field: "dev" };
    if (node.dev !== undefined) {
      const found = this.manifest.devices.find((d) => d.role === node.dev);
      if (!found)
        throw new Problem("unknown-role", field, `no device has the role ${show(node.dev)}`);
      if (!offers(found))
        throw new Problem("missing-capability", field, `${node.dev} has no ${cap}`);
      return found.caps[cap];
    }
    const able = this.manifest.devices.filter(offers);
    if (able.length === 0) throw new Problem("missing-capability", at, `no device has ${cap}`);
    // Custom actions and events: the name decides, not the capability alone.
    const matching =
      cap === "custom"
        ? able.filter((d) => d.caps.custom[list]?.some((entry) => entry.name === name))
        : able;
    if (matching.length > 1) {
      const roles = matching.map((d) => d.role).join(", ");
      throw new Problem("ambiguous-role", at, `dev is missing and several devices match: ${roles}`);
    }
    return (matching[0] ?? able[0]).caps[cap];
  }

  choice(value, allowed, at, what) {
    if (typeof value !== "string") {
      throw new Problem("bad-field", at, `${at.field} must be a ${what}, got ${show(value)}`);
    }
    if (!allowed.includes(value)) {
      throw new Problem(
        "unknown-value",
        at,
        `${what} ${show(value)} is not one of: ${allowed.join(", ")}`,
      );
    }
  }

  text(node, field, at) {
    if (!isText(node[field], 24)) {
      throw new Problem(
        "bad-field",
        { ...at, field },
        `${field} must be a text of 1 to 24 characters`,
      );
    }
    return node[field];
  }

  /** A symbol, a number in a range (level 2) or an expression (level 3). */
  amount(value, at, { symbols, min, max, integer = true, expressions = true }) {
    if (typeof value === "string") {
      this.choice(value, symbols, at, "symbol");
    } else if (typeof value === "number") {
      if (integer && !Number.isInteger(value)) {
        throw new Problem("bad-field", at, `${at.field} must be a whole number, got ${value}`);
      }
      if (value < min || value > max) {
        throw new Problem(
          "out-of-range",
          at,
          `${at.field} must be between ${min} and ${max}, got ${value}`,
        );
      }
      this.need(2, at);
    } else if (expressions && !this.immediate && isObject(value)) {
      this.expression(value, at, 1);
    } else {
      throw new Problem("bad-field", at, `${at.field} has no usable value: ${show(value)}`);
    }
  }

  speed(value, at, { speeds = SPEEDS, reverse = false }, backwards = false) {
    this.amount(value, at, { symbols: Object.keys(speeds), min: -100, max: 100 });
    const negative = typeof value === "number" ? (backwards ? value > 0 : value < 0) : backwards;
    if (negative && !reverse && !isObject(value)) {
      const field = backwards ? "dir" : at.field;
      throw new Problem("out-of-range", { ...at, field }, "this motor cannot run backwards");
    }
  }

  duration(value, at, expressions = true) {
    const symbols = Object.keys(DURATIONS);
    this.amount(value, at, { symbols, min: 0.1, max: 3600, integer: false, expressions });
  }

  variable(name) {
    this.variables.add(name);
  }

  expression(value, at, depth) {
    if (typeof value === "number") return;
    if (!isObject(value)) throw new Problem("bad-field", at, `not an expression: ${show(value)}`);
    if (depth > LIMITS.depth) {
      throw new Problem("too-deep", at, `expression is nested deeper than ${LIMITS.depth}`);
    }
    this.need(3, at);
    const kinds = ["val", "var", "is", "fn"].filter((key) => has(value, key));
    if (kinds.length !== 1) {
      throw new Problem("bad-field", at, "an expression needs exactly one of val, var, is, fn");
    }
    switch (kinds[0]) {
      case "val": {
        const { values } = this.device(value, "distance-sensor", at);
        this.choice(value.val, Object.keys(values), at, "reading");
        break;
      }
      case "var":
        if (!isText(value.var, 24)) throw new Problem("bad-field", at, "var must be a name");
        this.variable(value.var);
        break;
      case "is":
        this.choice(value.is, ["color", "near", "far"], at, "state");
        if (value.is === "color") {
          this.choice(value.color, this.device(value, "color-sensor", at).colors, at, "colour");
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

  trigger(node, at, waiting) {
    if (!isObject(node)) throw new Problem("bad-field", at, `${at.field} must be a trigger`);
    if (typeof node.type !== "string") throw new Problem("bad-field", at, "type is missing");
    if (!has(TRIGGERS, node.type)) {
      throw new Problem("unknown-trigger", at, `unknown trigger ${show(node.type)}`);
    }
    if (waiting && (node.type === "start" || node.type === "timer")) {
      throw new Problem("bad-field", at, `wait.until cannot wait for ${node.type}`);
    }
    const { cap, level } = TRIGGERS[node.type];
    this.need(level, at);
    const caps = cap && this.device(node, cap, at, node.name, "events");
    const field = (name) => ({ ...at, field: name });
    switch (node.type) {
      case "color":
        this.choice(node.color, caps.colors, field("color"), "colour");
        break;
      case "button":
        this.choice(
          node.button,
          caps.buttons.map((b) => b.name),
          field("button"),
          "button",
        );
        break;
      case "event": {
        const events = caps.events ?? [];
        this.choice(
          node.name,
          events.map((e) => e.name),
          field("name"),
          "event",
        );
        this.need(events.find((e) => e.name === node.name).level ?? 2, at);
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

  args(step, params, at) {
    const args = step.args ?? {};
    if (!isObject(args))
      throw new Problem("bad-field", { ...at, field: "args" }, "args must be an object");
    for (const param of params) {
      const place = { ...at, field: param.name };
      const value = args[param.name];
      if (value === undefined)
        throw new Problem("bad-field", place, `parameter ${param.name} is missing`);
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
          this.amount(value, place, { ...param, symbols: Object.keys(param.positions) });
          break;
        default:
          this.amount(value, place, { symbols: [], min: 1, max: 99 });
      }
    }
  }

  step(step, at, depth, alone) {
    if (!isObject(step)) throw new Problem("bad-field", at, "a step must be an object");
    if (typeof step.op !== "string")
      throw new Problem("bad-field", { ...at, field: "op" }, "op is missing");
    if (!has(OPS, step.op)) {
      throw new Problem("unknown-op", { ...at, field: "op" }, `unknown op ${show(step.op)}`);
    }
    if (++this.steps > LIMITS.steps) {
      throw new Problem("too-many-steps", at, `more than ${LIMITS.steps} steps`);
    }
    const { cap, level } = OPS[step.op];
    this.need(level, at);
    const caps = cap && this.device(step, cap, at, step.name, "actions");
    const field = (name) => ({ ...at, field: name });
    switch (step.op) {
      case "motor.run":
        if (step.dir !== undefined && step.dir !== "fwd" && step.dir !== "rev") {
          throw new Problem(
            "bad-field",
            field("dir"),
            `dir must be fwd or rev, got ${show(step.dir)}`,
          );
        }
        this.speed(step.speed, field("speed"), caps, step.dir === "rev");
        break;
      case "wait":
        this.duration(step.time, field("time"));
        break;
      case "light.set":
        this.amount(step.level, field("level"), {
          symbols: Object.keys(caps.levels ?? LEVELS),
          min: 0,
          max: 100,
        });
        break;
      case "rgb.set":
        this.choice(step.color, caps.colors, field("color"), "colour");
        break;
      case "sound.play":
        this.choice(
          step.sound,
          caps.sounds.map((s) => s.name),
          field("sound"),
          "sound",
        );
        break;
      case "position.set":
        this.amount(step.pos, field("pos"), { ...caps, symbols: Object.keys(caps.positions) });
        break;
      case "act": {
        const actions = caps.actions ?? [];
        this.choice(
          step.name,
          actions.map((a) => a.name),
          field("name"),
          "action",
        );
        const action = actions.find((a) => a.name === step.name);
        this.need(action.level ?? 1, at);
        this.args(step, action.params ?? [], at);
        break;
      }
      case "repeat": {
        const { count } = step;
        // Level 1 knows only the arrow at the end of the row: 2 to 6 times or forever.
        const arrow = alone && (count === "forever" || (count >= 2 && count <= 6));
        if (!arrow) this.need(2, at);
        if (typeof count !== "number" || !arrow) {
          this.amount(count, field("count"), { symbols: ["forever"], min: 1, max: 99 });
        } else if (!Number.isInteger(count)) {
          throw new Problem(
            "bad-field",
            field("count"),
            `count must be a whole number, got ${count}`,
          );
        }
        this.sequence(step.do, at, "do", at.path, depth + 1, false);
        break;
      }
      case "wait.until":
        this.trigger(step.until, field("until"), true);
        break;
      case "if":
        this.expression(step.cond, field("cond"), 1);
        this.sequence(step.then, at, "then", [...at.path, 0], depth + 1, false);
        if (step.else !== undefined)
          this.sequence(step.else, at, "else", [...at.path, 1], depth + 1, false);
        break;
      case "var.set":
      case "var.change":
        this.variable(this.text(step, "name", at));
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

  sequence(steps, parent, field, path, depth, top) {
    if (!Array.isArray(steps)) {
      throw new Problem("bad-field", { ...parent, field }, `${field} must be a list of steps`);
    }
    steps.forEach((step, index) => {
      const at = { rule: parent.rule, path: [...path, index] };
      if (depth > LIMITS.depth) {
        throw new Problem("too-deep", at, `steps are nested deeper than ${LIMITS.depth}`);
      }
      this.step(step, at, depth, top && steps.length === 1);
    });
  }

  program(program) {
    if (!isObject(program)) throw new Problem("bad-field", {}, "a program must be an object");
    if (program.v !== 1) {
      throw new Problem(
        "bad-version",
        { field: "v" },
        `format version ${show(program.v)} is not supported`,
      );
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
      throw new Problem(
        "too-many-rules",
        { rule: LIMITS.rules },
        `more than ${LIMITS.rules} rules`,
      );
    }
    program.rules.forEach((rule, index) => {
      const at = { rule: index };
      if (!isObject(rule)) throw new Problem("bad-field", at, "a rule must be an object");
      if (index > 0) this.need(2, at);
      this.trigger(rule.when, { ...at, field: "when" }, false);
      const { mode = "restart" } = rule;
      if (!["restart", "ignore", "queue"].includes(mode)) {
        throw new Problem("bad-field", { ...at, field: "mode" }, `unknown mode ${show(mode)}`);
      }
      if (mode !== "restart") this.need(3, { ...at, field: "mode" });
      this.sequence(rule.do, at, "do", [], 1, true);
    });
  }
}

/** Checks a program against a valid manifest; returns its level. Throws a Problem. */
export function checkProgram(program, manifest) {
  const checker = new ProgramChecker(manifest);
  checker.program(program);
  const { level, at } = checker.reached;
  if (level > manifest.maxLevel) {
    throw new Problem(
      "unsupported-level",
      at ?? {},
      `needs level ${level}, the device supports up to ${manifest.maxLevel}`,
    );
  }
  return level;
}

/** Checks a program as text, as it arrives at the device. */
export function checkProgramText(text, manifest) {
  const bytes = Buffer.byteLength(text);
  if (bytes > LIMITS.bytes) {
    throw new Problem("too-large", {}, `${bytes} bytes, at most ${LIMITS.bytes} are allowed`);
  }
  let program;
  try {
    program = JSON.parse(text);
  } catch {
    throw new Problem("bad-json", {}, "not valid JSON");
  }
  return checkProgram(program, manifest);
}

/** Checks an immediate action (`do`). */
export function checkAction(action, manifest) {
  new ProgramChecker(manifest, true).step(action, { path: [] }, 1, false);
}

/** Why a device could not receive this resolved action, or undefined. For vectors. */
export function resolvedActionProblem(action, manifest) {
  const caps = manifest.devices.find((d) => d.role === action.dev)?.caps;
  if (!caps) return `no device has the role ${show(action.dev)}`;
  const cap = action.op === "sound.stop" ? "sound" : OPS[action.op].cap;
  if (!caps[cap]) return `${action.dev} has no ${cap}`;
  const within = (value, min, max) =>
    typeof value === "number" && value >= min && value <= max
      ? undefined
      : `${show(value)} is not between ${min} and ${max}`;
  const oneOf = (value, names) =>
    names.includes(value) ? undefined : `${show(value)} is not one of: ${names.join(", ")}`;
  const names = (entries = []) => entries.map((entry) => entry.name);
  const speed = (value, { reverse = false, max = 100 }) => within(value, reverse ? -max : 0, max);

  switch (action.op) {
    case "motor.run":
      return speed(action.speed, caps.motor);
    case "rgb.set":
      return oneOf(action.color, caps.rgb.colors);
    case "sound.play":
      return oneOf(action.sound, names(caps.sound.sounds));
    case "position.set":
      return within(action.pos, caps.position.min, caps.position.max);
    case "act": {
      const custom = caps.custom.actions?.find((entry) => entry.name === action.name);
      if (!custom) return oneOf(action.name, names(caps.custom.actions));
      const { params = [] } = custom;
      const args = action.args ?? {};
      const extra = Object.keys(args).find((key) => !names(params).includes(key));
      if (extra) return `${action.name} has no parameter ${extra}`;
      const check = {
        speed: (value, { reverse }) => speed(value, { reverse }),
        time: (value) => within(value, 0.1, 3600),
        color: (value, { colors }) => oneOf(value, colors),
        position: (value, { min, max }) => within(value, min, max),
        count: (value) => within(value, 1, 99),
      };
      for (const param of params) {
        const problem = check[param.type](args[param.name], param);
        if (problem) return `parameter ${param.name}: ${problem}`;
      }
      return undefined;
    }
    default:
      return undefined;
  }
}

// --------------------------------------------------------------------------- manifest

/** Manifest rules the schema cannot express. The schema has to be checked first. */
export function checkManifest(manifest) {
  const seen = new Set();
  manifest.devices.forEach((device, index) => {
    const fail = (code, field, message) => {
      throw new Problem(code, { device: index, field }, `${device.role}: ${message}`);
    };
    const unique = (list, field) => {
      const names = new Set();
      for (const { name } of list ?? []) {
        if (names.has(name)) fail("duplicate-name", field, `${show(name)} is listed twice`);
        names.add(name);
      }
    };
    const range = ({ min, max }, field) => {
      if (min >= max) fail("out-of-range", field, `min ${min} is not below max ${max}`);
    };
    const positions = (item, field) => {
      range(item, field);
      for (const [name, value] of Object.entries(item.positions)) {
        if (value < item.min || value > item.max) {
          fail(
            "out-of-range",
            field,
            `position ${name} (${value}) is outside ${item.min} to ${item.max}`,
          );
        }
      }
    };

    if (seen.has(device.role)) fail("duplicate-name", "role", "the role is used twice");
    seen.add(device.role);

    const { caps } = device;
    if (caps.position) {
      positions(caps.position, "position");
      const { safe } = caps.position;
      if (safe !== undefined && !has(caps.position.positions, safe)) {
        fail("unknown-value", "position", `safe position ${show(safe)} is not in positions`);
      }
    }
    const sensor = caps["distance-sensor"];
    if (sensor) {
      for (const value of Object.values(sensor.values)) range(value, "distance-sensor");
      const { min, max } = sensor.values.distance;
      const { near, far = near } = sensor;
      if (near < min || far > max) {
        fail("out-of-range", "distance-sensor", `near and far must be between ${min} and ${max}`);
      }
      if (far < near) fail("out-of-range", "distance-sensor", `far ${far} is below near ${near}`);
    }
    unique(caps.sound?.sounds, "sound");
    unique(caps.buttons?.buttons, "buttons");
    unique(caps.custom?.actions, "custom");
    unique(caps.custom?.events, "custom");
    for (const { params, until } of caps.custom?.actions ?? []) {
      if (until !== undefined && !caps.custom.events?.some(({ name }) => name === until)) {
        fail("unknown-value", "custom", `the device has no event ${show(until)}`);
      }
      unique(params, "custom");
      for (const param of params ?? []) if (param.type === "position") positions(param, "custom");
    }
  });
}
