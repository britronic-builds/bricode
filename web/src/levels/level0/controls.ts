// One control per capability. Every value it offers comes from the manifest. What is lit is
// what the device reported, not what was tapped.

import {
  BRIGHTNESS_SYMBOLS,
  DURATION_SYMBOLS,
  levelsOf,
  offered,
  SPEED_SYMBOLS,
  speedsOf,
  type Capability,
  type Device,
  type Param,
  type SpeedSymbol,
  type State,
} from "../../core";
import type { Values } from "../../runtime";
import { h, replay } from "../../ui/dom";
import { distinguish, image, type Icons, type Numbered, type Picture } from "../../ui/icons";
import type { Perform } from "../level";
import { createSlider } from "./slider";

/** The part of a card that operates one capability of a device. */
export interface Control {
  element: HTMLElement;
  /** Shows the values the device reported. */
  update?(values: Values): void;
  /** Shows something that happened. */
  event?(state: State): void;
  /** After a stop, or if the device is away: nothing may be sent until it is touched again. */
  halt?(): void;
  destroy?(): void;
}

/** What a control needs to know about its device and its surroundings. */
export interface ControlContext {
  device: Device;
  /** Speaking name of the device, for people who use a screen reader. */
  name: string;
  icons: Icons;
  perform: Perform;
  say(text: string): void;
  /** Without the tiles for single speeds: where there is little room, the slider is enough. */
  sliderOnly?: boolean;
}

/** Builds the control of one capability; undefined if the device does not have it. */
type Create = (context: ControlContext) => Control | undefined;

/** How many dice faces are offered for a count; more would be too much to choose from. */
const COUNTS = [1, 2, 3];

/** A row of tiles that belong together. */
const row = (kind: string, ...children: HTMLElement[]) =>
  h("div", { class: "bc-row", "data-control": kind }, ...children);

/** A tile that reads its name aloud and acts when tapped. */
function tile(
  { name, say }: ControlContext,
  numbered: Numbered,
  onTap: () => void,
  size = "",
): HTMLButtonElement {
  const { text } = numbered.picture;
  const { count } = numbered;
  const label = `${name}: ${text}${count ? ` ${count}` : ""}`;
  const button = h(
    "button",
    { type: "button", class: `bc-tile ${size}`, "aria-label": label },
    image(numbered),
  );
  button.addEventListener("click", () => {
    replay(button, "bc-tapped");
    say(text);
    onTap();
  });
  return button;
}

/** Tiles of which at most one is lit. */
function choice<T>(
  context: ControlContext,
  values: readonly T[],
  picture: (value: T) => Picture,
  onTap: (value: T) => void,
  size?: string,
) {
  const pictures = distinguish(values.map(picture));
  const tiles = pictures.map((numbered, index) =>
    tile(context, numbered, () => onTap(values[index] as T), size),
  );
  const select = (selected: (value: T) => boolean) =>
    tiles.forEach((button, index) =>
      button.setAttribute("aria-pressed", String(selected(values[index] as T))),
    );
  return { tiles, select };
}

/** A picture that shows something and cannot be tapped. */
function display(kind: string, name: string) {
  const element = h("div", { class: "bc-display", role: "img", "data-control": kind });
  let shown = "";
  const show = (picture: Picture) => {
    if (picture.src === shown) return;
    shown = picture.src;
    element.replaceChildren(image({ picture }));
    element.setAttribute("aria-label", `${name}: ${picture.text}`);
  };
  return { element, show };
}

/** Direction, a slider for the speed, and one tile per speed symbol. */
const motor: Create = (context) => {
  const cap = context.device.caps.motor;
  if (!cap) return undefined;
  const { icons, perform, device, name, say } = context;
  const dev = device.role;
  const table = speedsOf(cap);
  /** What the device makes of a symbol: `max` limits it. */
  const percent = (symbol: SpeedSymbol) => Math.min(table[symbol] ?? 0, cap.max ?? 100);
  const symbols = offered(SPEED_SYMBOLS, table);
  const slowest = symbols[0] ?? "slow";
  const fastest = symbols.at(-1) ?? slowest;
  const [min, max] = [percent(slowest), percent(fastest)];
  let backwards = false;

  const run = (speed: number) =>
    perform({ op: "motor.run", dev, speed, ...(backwards && { dir: "rev" as const }) });
  const picture = (value: number) => {
    const distance = (symbol: SpeedSymbol) => Math.abs(percent(symbol) - value);
    const nearest = symbols.reduce((a, b) => (distance(b) < distance(a) ? b : a), slowest);
    return icons.get(`speed-${nearest}`);
  };
  const textOf = (symbol: SpeedSymbol) => icons.get(`speed-${symbol}`).text;
  const speeds = choice(
    context,
    symbols,
    (symbol) => icons.get(`speed-${symbol}`),
    (symbol) => slider?.set(percent(symbol)),
  );
  // With only one speed there is nothing to choose.
  const slider =
    min < max
      ? createSlider({
          min,
          max,
          value: min,
          label: `${name}: ${textOf(slowest)} – ${textOf(fastest)}`,
          picture,
          send: run,
          changed: (value) => speeds.select((symbol) => percent(symbol) === value),
          released: (value) => say(picture(value).text),
        })
      : undefined;

  type Direction = "rev" | "stop" | "fwd";
  const directions: Direction[] = cap.reverse ? ["rev", "stop", "fwd"] : ["stop", "fwd"];
  const direction = choice(
    context,
    directions,
    (value) => icons.get(`motor-${value}`),
    (value) => {
      // What the slider still wants to send must not come after this.
      slider?.halt();
      if (value === "stop") {
        void perform({ op: "motor.stop", dev });
        return;
      }
      backwards = value === "rev";
      void run(slider?.value ?? min);
    },
    "bc-large",
  );
  const element = h("div", { "data-control": "motor" }, row("motor-direction", ...direction.tiles));
  if (slider) {
    slider.element.dataset.control = "motor-speed";
    // The slider for everything in between, the tiles for the three that are easy to find again.
    element.append(slider.element);
    if (!context.sliderOnly) element.append(row("motor-symbols", ...speeds.tiles));
  }

  return {
    element,
    update({ motor: value }) {
      if (typeof value === "number" && value !== 0) {
        backwards = value < 0;
        slider?.report(Math.abs(value));
      }
      const now = typeof value !== "number" ? undefined : Math.sign(value);
      direction.select((it) => now === { rev: -1, stop: 0, fwd: 1 }[it]);
    },
    event({ key, value }) {
      // Maybe stopped by someone else: a finger on the slider must not start it again.
      if (key === "motor" && value === 0) slider?.halt();
    },
    halt: () => slider?.halt(),
    destroy: () => slider?.destroy(),
  };
};

/** One tile per brightness. */
const light: Create = (context) => {
  const cap = context.device.caps.light;
  if (!cap) return undefined;
  const table = levelsOf(cap);
  const { tiles, select } = choice(
    context,
    offered(BRIGHTNESS_SYMBOLS, table),
    (level) => context.icons.get(`light-${level}`),
    (level) => context.perform({ op: "light.set", dev: context.device.role, level }),
  );
  return {
    element: row("light", ...tiles),
    update: (values) => select((level) => values.light === table[level]),
  };
};

/** One tile per colour. */
const rgb: Create = (context) => {
  const cap = context.device.caps.rgb;
  if (!cap) return undefined;
  const { tiles, select } = choice(
    context,
    cap.colors,
    (color) => context.icons.color(color),
    (color) => context.perform({ op: "rgb.set", dev: context.device.role, color }),
  );
  return {
    element: row("rgb", ...tiles),
    update: (values) => select((color) => values.rgb === color),
  };
};

/** One tile per sound. */
const sound: Create = (context) => {
  const cap = context.device.caps.sound;
  if (!cap) return undefined;
  const { tiles } = choice(
    context,
    cap.sounds,
    (entry) => context.icons.named("sound", entry),
    ({ name }) => context.perform({ op: "sound.play", dev: context.device.role, sound: name }),
  );
  return { element: row("sound", ...tiles) };
};

/** One tile per named position. */
const position: Create = (context) => {
  const cap = context.device.caps.position;
  if (!cap) return undefined;
  const value = (name: string) => cap.positions[name] ?? cap.min;
  const { tiles, select } = choice(
    context,
    Object.keys(cap.positions),
    (name) => context.icons.position(name, value(name), cap),
    (name) => context.perform({ op: "position.set", dev: context.device.role, pos: name }),
  );
  return {
    element: row("position", ...tiles),
    update: (values) => select((name) => values.position === value(name)),
  };
};

/** Shows the colour the sensor sees. */
const colorSensor: Create = ({ device, icons, name }) => {
  if (!device.caps["color-sensor"]) return undefined;
  const { element, show } = display("color-sensor", name);
  return {
    element,
    update: ({ color }) => show(icons.color(typeof color === "string" ? color : "none")),
  };
};

/** Shows whether something is near. */
const distanceSensor: Create = ({ device, icons, name }) => {
  const cap = device.caps["distance-sensor"];
  if (!cap) return undefined;
  const { near, far = near } = cap;
  const { element, show } = display("distance-sensor", name);
  let isNear = false;
  return {
    element,
    update({ distance }) {
      // Between the two thresholds the state stays as it was.
      if (typeof distance !== "number") isNear = false;
      else if (distance <= near) isNear = true;
      else if (distance > far) isNear = false;
      show(icons.get(isNear ? "when-near" : "when-far"));
    },
  };
};

/** Shows the buttons of the device and lights the one that is pressed. */
const buttons: Create = ({ device, icons, name }) => {
  const cap = device.caps.buttons;
  if (!cap) return undefined;
  const pictures = distinguish(cap.buttons.map((button) => icons.named("button", button)));
  const elements = pictures.map((numbered) =>
    h(
      "div",
      { class: "bc-display", role: "img", "aria-label": `${name}: ${numbered.picture.text}` },
      image(numbered),
    ),
  );
  return {
    element: row("buttons", ...elements),
    event({ key, value }) {
      if (key !== "button") return;
      const element = elements[cap.buttons.findIndex((button) => button.name === value)];
      // Devices report only that a button was pressed, not that it was released.
      if (element) replay(element, "bc-flash");
    },
  };
};

/** One tile per action of the project, with a picker for each of its parameters. */
const custom: Create = (context) => {
  // Level 1 is the lowest an action can name, so level 0 shows the same ones as level 1.
  const actions = (context.device.caps.custom?.actions ?? []).filter(
    ({ level = 1 }) => level === 1,
  );
  if (actions.length === 0) return undefined;
  const { icons, perform, device } = context;
  const pictures = distinguish(actions.map((action) => icons.named("custom", action)));
  const plain: HTMLElement[] = [];
  const withParams: HTMLElement[] = [];
  actions.forEach(({ name, params = [] }, index) => {
    const args: Record<string, string | number> = {};
    const act = () => {
      const given = params.length > 0 ? { args: { ...args } } : {};
      perform({ op: "act", dev: device.role, name, ...given });
    };
    const main = tile(context, pictures[index] as Numbered, act, "bc-large");
    main.dataset.action = name;
    if (params.length === 0) {
      plain.push(main);
      return;
    }
    const pickers = params.map((param) => picker(context, param, args, act));
    withParams.push(
      h("div", { class: "bc-action" }, main, h("div", { class: "bc-params" }, ...pickers)),
    );
  });
  if (plain.length > 0) plain.splice(0, plain.length, row("actions", ...plain));
  return { element: h("div", { "data-control": "custom" }, ...plain, ...withParams) };
};

/** The values for one parameter. Tapping one does the action with it right away. */
function picker(
  context: ControlContext,
  param: Param,
  args: Record<string, string | number>,
  act: () => void,
): HTMLElement {
  const { icons } = context;
  const values = ((): [string | number, Picture][] => {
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
  const show = () => select(([value]) => value === args[param.name]);
  const { tiles, select } = choice(
    context,
    values,
    ([, picture]) => picture,
    ([value]) => {
      args[param.name] = value;
      show();
      act();
    },
  );
  args[param.name] = values[0]?.[0] ?? 1;
  show();
  const element = row("param", ...tiles);
  element.dataset.param = param.name;
  return element;
}

/** The control of each capability. */
export const CONTROLS: Record<Capability, Create> = {
  motor,
  light,
  rgb,
  sound,
  position,
  "color-sensor": colorSensor,
  "distance-sensor": distanceSensor,
  buttons,
  custom,
};
