// Finds out which example or vector uses which element of the program format.

const isObject = (v) => typeof v === "object" && v !== null && !Array.isArray(v);

const kind = (value) =>
  typeof value === "string" ? "symbol" : isObject(value) ? "expression" : "number";

/** All elements a complete set of examples and vectors has to contain, by table. */
export const ELEMENTS = {
  Triggers: ["start", "color", "near", "far", "button", "event", "timer", "message"].map(
    (type) => `when ${type}`,
  ),
  Steps: [
    ...["motor.run", "motor.stop", "wait", "light.set", "rgb.set", "sound.play", "act", "repeat"],
    ...["wait.until", "position.set", "stop.all", "if", "var.set", "var.change", "send"],
  ],
  Values: [
    ...["speed", "duration", "brightness", "position"].flatMap((q) =>
      ["symbol", "number", "expression"].map((k) => `${q}: ${k}`),
    ),
    ...["count: number", "count: forever", "count: expression", "color: name"],
  ],
  Expressions: [
    ...["val", "var", "is color", "is near", "is far"],
    ...["add", "sub", "mul", "div", "eq", "ne", "lt", "le", "gt", "ge", "and", "or", "not"].map(
      (fn) => `fn ${fn}`,
    ),
  ],
  Options: [
    ...["dir fwd", "dir rev", "mode restart", "mode ignore", "mode queue", "dev missing"],
    ...["color", "near", "far", "button", "event", "message"].map((type) => `until ${type}`),
    ...["speed", "time", "color", "position", "count"].map((type) => `parameter ${type}`),
  ],
};

const QUANTITY = {
  "motor.run": ["speed", "speed"],
  wait: ["duration", "time"],
  "light.set": ["brightness", "level"],
  "position.set": ["position", "pos"],
};

export function elementsOf(program, manifest) {
  const found = new Set();
  const expression = (value) => {
    if (!isObject(value)) return;
    if (value.val) found.add("val");
    if (value.var) found.add("var");
    if (value.is) found.add(`is ${value.is}`);
    if (value.fn) found.add(`fn ${value.fn}`);
    expression(value.a);
    expression(value.b);
  };
  const quantity = (name, value) => {
    found.add(`${name}: ${name === "count" && value === "forever" ? "forever" : kind(value)}`);
    expression(value);
  };
  const step = (s) => {
    found.add(s.op);
    if (s.op in QUANTITY) {
      const [name, field] = QUANTITY[s.op];
      quantity(name, s[field]);
    }
    if (s.color) found.add("color: name");
    if (s.dir) found.add(`dir ${s.dir}`);
    if (/^(motor|light|rgb|sound|position)\.|^act$/.test(s.op) && !s.dev) found.add("dev missing");
    if (s.op === "repeat") quantity("count", s.count);
    if (s.until) found.add(`until ${s.until.type}`);
    if (s.op === "act") {
      const actions = manifest.devices.flatMap((d) => d.caps.custom?.actions ?? []);
      for (const param of actions.find((a) => a.name === s.name)?.params ?? []) {
        found.add(`parameter ${param.type}`);
      }
      Object.values(s.args ?? {}).forEach(expression);
    }
    expression(s.cond);
    if (s.op.startsWith("var.")) expression(s.value);
    [s.do, s.then, s.else].forEach((steps) => steps?.forEach(step));
  };
  for (const rule of program.rules) {
    found.add(`when ${rule.when.type}`);
    if (rule.when.type === "timer") quantity("duration", rule.when.every);
    if (rule.mode) found.add(`mode ${rule.mode}`);
    rule.do.forEach(step);
  }
  return found;
}

/** Markdown table for spec/README.md. `uses`: Map element -> list of files. */
export function coverageTable(uses) {
  const lines = [];
  for (const [title, elements] of Object.entries(ELEMENTS)) {
    lines.push("", `**${title}**`, "", "| Element | Files | For example |", "|---|---|---|");
    for (const element of elements) {
      const files = uses.get(element) ?? [];
      lines.push(
        `| \`${element}\` | ${files.length} | ${files
          .slice(0, 2)
          .map((f) => `\`${f}\``)
          .join(", ")} |`,
      );
    }
  }
  return lines.join("\n") + "\n";
}
