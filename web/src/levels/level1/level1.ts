import {
  CHAIN_COUNTS,
  chainIndex,
  chainProgram,
  finishProgram,
  LIMITS,
  runAtOnce,
  simultaneous,
  stepsBetween,
  type Chain,
  type ChainCount,
  type ImmediateAction,
  type Run,
  type Step,
} from "../../core";
import { h, replay, setChildren } from "../../ui/dom";
import { onResize, tileFor, tileSizes } from "../../ui/fit";
import { image } from "../../ui/icons";
import type { LevelContext, LevelView } from "../level";
import { Dragger } from "./drag";
import { createDrive } from "./drive";
import { Places, programOf } from "./places";
import { isRecorded, Recorder } from "./recorder";
import { PLACES, type StoredChain } from "./storage";
import { findVariant, groupsOf, textOf, type Kind, type Variant } from "./tiles";
import { Tryout } from "./tryout";

/** What fits on a tablet without scrolling, and more than a child can keep in mind. */
const MAX_TILES = 30;
/** A recording has a pause after every step. Nobody has to build it, so it may be longer. */
const MAX_RECORDED = 48;
/** Sizes of the tiles: in the chain, and on the shelf. */
const LARGEST = { chain: 96, shelf: 84 };
/** From this size down there is less space between the tiles, and smaller values on them. */
const TIGHT = 80;
/** Around and between the tiles of the chain, as in style.css. */
const CHAIN_SPACE = { padding: 16, gap: { width: 14, height: 18 } };
/** The part of the height that the shelf may take; the rest is for the chain. */
const SHELF_SHARE = 0.37;
/** How often the row shows what was recorded. */
const RECORDING_MS = 250;
/** Two taps within this time are meant as one. */
const DOUBLE_TAP_MS = 600;
/** How far beside the row a tile still snaps in. */
const SNAP = 40;

/** A step with a number instead of a symbol, as only a recording produces it. */
const isExact = (step: Step) =>
  (step.op === "wait" && typeof step.time === "number") ||
  (step.op === "motor.run" && typeof step.speed === "number");

/** One tile of the chain. */
interface Item {
  kind: Kind;
  index: number;
  element: HTMLElement;
  /** Steps in front of this one whose device is missing at the moment. They are only kept. */
  lost: unknown[];
  /** Holds the tiles that act at the same time, if this one is the first of them. */
  stack: HTMLElement;
}

/** Level 1, picture chain: tiles in a row that the device goes through from left to right. */
export function createLevel1(context: LevelContext): LevelView {
  const { runtime, manifest, icons, say } = context;
  const groups = groupsOf(manifest, icons);
  const tryout = new Tryout(runtime);
  const drive = createDrive(context, (role) => tryout.release(role), sending);
  const dragger = new Dragger();
  const places = new Places(runtime, manifest, { load: showChain, update: showPlaces });

  const items: Item[] = [];
  let count: ChainCount = 1;
  /** As in Item, behind the last one. */
  let lostAtEnd: unknown[] = [];
  /** The program that was started last, as text: only for this one the light is right. */
  let { started } = places;
  /** Where the running chain was reported last; -1 before its first step. */
  let position: number | undefined;

  let recorder: Recorder | undefined;
  let recordingTimer: ReturnType<typeof setInterval> | undefined;

  // The row

  const flag = h(
    "button",
    { type: "button", class: "bc-tile bc-start", "aria-label": icons.get("start").text },
    image({ picture: icons.get("start") }),
  );
  flag.addEventListener("click", start);
  const arrow = h("button", { type: "button", class: "bc-tile bc-repeat" });
  arrow.addEventListener("click", () => {
    count = CHAIN_COUNTS[(CHAIN_COUNTS.indexOf(count) + 1) % CHAIN_COUNTS.length] ?? 1;
    showCount();
    changed();
    replay(arrow, "bc-tapped");
    say(icons.get(`count-${count}`).text);
  });
  // Clears the whole chain, and is the way back as long as nothing new is in its place.
  const clear = h("button", { type: "button", class: "bc-tile bc-clear" });
  let clearedAt = -Infinity;
  clear.addEventListener("click", ({ timeStamp }) => {
    // A second tap by accident would undo the first.
    if (timeStamp - clearedAt < DOUBLE_TAP_MS) return;
    clearedAt = timeStamp;
    say(icons.get(places.canRestore ? "undo" : "clear").text);
    tryout.finish();
    if (places.canRestore) places.restore();
    else places.clear();
  });
  const gap = h("div", { class: "bc-gap" });
  const camera = h(
    "button",
    { type: "button", class: "bc-tile bc-record", "aria-label": icons.get("record").text },
    image({ picture: icons.get("record") }),
  );
  camera.addEventListener("click", () => {
    if (recorder) finishRecording();
    else startRecording();
  });
  // Any speed and any pause need a device that takes numbers.
  const canRecord = manifest.maxLevel >= 2;
  const row = h("div", { class: "bc-chain" }, flag, arrow);
  // One after the other, or what happens at the same time on top of each other.
  const view = h("button", { type: "button", class: "bc-tile bc-view" });
  view.addEventListener("click", () => {
    dragger.cancel();
    places.stacked = !places.stacked;
    say(icons.get(places.stacked ? "view-stacks" : "view-row").text);
    showView();
    arrange();
    fitChain();
    replay(view, "bc-tapped");
  });

  /** The button has the picture of the view it leads to. */
  function showView(): void {
    const picture = icons.get(places.stacked ? "view-row" : "view-stacks");
    view.setAttribute("aria-label", picture.text);
    view.replaceChildren(image({ picture }));
    row.classList.toggle("bc-stacked", places.stacked);
  }

  /** Brings the tiles in the row in line with `items`. Tiles that are in place do not move. */
  function arrange(): void {
    const middle = places.stacked
      ? simultaneous(chain().steps, manifest).map((indexes) => {
          const group = indexes.map((index) => items[index] as Item);
          const { stack } = group[0] as Item;
          setChildren(
            stack,
            group.map((item) => item.element),
          );
          return stack;
        })
      : items.map((item) => item.element);
    setChildren(row, [flag, ...middle, arrow]);
  }
  const bin = h("div", { class: "bc-bin", hidden: true }, image({ picture: icons.get("bin") }));

  /** Shows on the arrow how often the chain runs. */
  function showCount(): void {
    const { text } = icons.get("repeat");
    const picture = icons.get(`count-${count}`);
    arrow.replaceChildren(
      image({ picture: icons.get("repeat") }),
      h("span", { class: "bc-values" }, image({ picture })),
    );
    arrow.setAttribute("aria-label", `${text}: ${picture.text}`);
    arrow.dataset.count = String(count);
  }

  /** The button clears the chain, or brings back what it cleared last. */
  function showClear(): void {
    const { canRestore } = places;
    clear.hidden = recorder !== undefined || (places.chain.steps.length === 0 && !canRestore);
    const picture = icons.get(canRestore ? "undo" : "clear");
    if (clear.getAttribute("aria-label") === picture.text) return;
    clear.setAttribute("aria-label", picture.text);
    clear.replaceChildren(image({ picture }));
  }

  /** The variant of its kind that a tile shows at the moment. */
  const variantOf = ({ kind, index }: Pick<Item, "kind" | "index">) =>
    kind.variants[index] as Variant;
  /** The chain as it is on the screen. */
  const chain = (): Chain => ({ steps: items.map((item) => variantOf(item).step), count });

  /** Only a chain the device accepts can be built, so that nothing has to be refused later. */
  function fits(next: Chain): boolean {
    const { steps, bytes } = runtime.hello?.limits ?? LIMITS;
    const most = next.steps.some(isExact) ? MAX_RECORDED : MAX_TILES;
    return (
      // The repeat arrow is a step, too.
      next.steps.length <= Math.min(most, steps - 1) &&
      new TextEncoder().encode(JSON.stringify(chainProgram({ ...next, count: "forever" })))
        .length <= bytes
    );
  }

  /** After every change of the chain: fits the tiles, stores the chain and updates the lights. */
  function changed({ save = true } = {}): void {
    arrange();
    fitChain();
    const { steps } = chain();
    const last = steps.at(-1);
    shelf.classList.toggle("bc-full", !fits({ steps: last ? [...steps, last] : steps, count }));
    if (save) {
      const kept = items.flatMap((item) => [...item.lost, variantOf(item).step]);
      places.change([...kept, ...lostAtEnd], count);
    }
    showRun(runtime.run, false);
  }

  /** Tiles as large as possible with the whole chain in view. */
  function fitChain(): void {
    const { padding, gap } = CHAIN_SPACE;
    const box = { width: row.clientWidth - 2 * padding, height: row.clientHeight - 2 * padding };
    if (box.width <= 0) return;
    const use = (size: number) => {
      row.style.setProperty("--chain-tile", `${size}px`);
      row.classList.toggle("bc-many", size <= TIGHT);
    };
    if (places.stacked) {
      // Stacks differ in size: trying is simpler than calculating.
      for (const size of tileSizes(LARGEST.chain)) {
        use(size);
        if (row.scrollHeight <= row.clientHeight) return;
      }
      return;
    }
    // The flag, the arrow, and one more: the gap where a tile is dropped must not move the rest.
    use(tileFor(items.length + 3, box, gap, LARGEST.chain));
  }

  /** The shelf takes what its tiles need, but leaves most of the height to the chain. */
  function fitShelf(): void {
    const most = element.clientHeight * SHELF_SHARE;
    for (const size of tileSizes(LARGEST.shelf)) {
      shelf.style.setProperty("--tile", `${size}px`);
      shelf.classList.toggle("bc-tight", size <= TIGHT);
      if (shelf.offsetHeight <= most) return;
    }
  }

  /** The content of a tile: big picture, small values, and the device if there are several. */
  function fill(element: HTMLElement, kind: Kind, variant: Variant): void {
    const text = textOf(variant);
    element.replaceChildren(image(variant.picture));
    if (variant.values.length > 0) {
      element.append(h("span", { class: "bc-values" }, ...variant.values.map(image)));
    }
    if (kind.owner) element.append(h("span", { class: "bc-who" }, image(kind.owner)));
    const name = kind.device ? icons.device(kind.device).text : undefined;
    element.setAttribute("aria-label", name ? `${name}: ${text}` : text);
    element.dataset.step = JSON.stringify(variant.step);
    element.classList.toggle("bc-exact", variant === kind.variants[0] && isExact(variant.step));
    if (kind.device) element.dataset.dev = kind.device.role;
  }

  /** Lets the device do what the tile says; the tile shakes if that fails. */
  const attempt = (element: HTMLElement, variant: Variant) => {
    tryout.perform(variant.step).catch(() => replay(element, "bc-shake"));
  };

  /** A tile of the chain: a tap shows its next variant, dragging moves it or throws it away. */
  function createItem(kind: Kind, index: number): Item {
    const element = h("button", { type: "button", class: "bc-tile" });
    const stack = h("div", { class: "bc-stack" });
    const item: Item = { kind, index, element, lost: [], stack };
    fill(element, kind, variantOf(item));
    const remove = () => {
      takeOut(item);
      changed();
    };
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const next = items[items.indexOf(item) + 1]?.element ?? arrow;
      remove();
      next.focus();
    });
    dragger.add(element, {
      tap() {
        const { variants } = kind;
        const next = { kind, index: (item.index + 1) % variants.length };
        const steps = items.map((it) => variantOf(it === item ? next : it).step);
        if (fits({ steps, count })) item.index = next.index;
        const variant = variantOf(item);
        fill(element, kind, variant);
        changed();
        replay(element, "bc-tapped");
        say(textOf(variant));
        attempt(element, variant);
      },
      start() {
        bin.hidden = false;
        element.hidden = true;
        beginDrop(
          items.filter((it) => it !== item),
          variantOf(item).step,
        );
        return true;
      },
      move(x, y) {
        const target = showDrop(x, y);
        bin.classList.toggle("bc-open", target === undefined);
      },
      drop(x, y) {
        const target = showDrop(x, y);
        endDrop();
        element.hidden = false;
        if (target === undefined) {
          remove();
          return;
        }
        takeOut(item);
        place(item, target);
      },
      cancel() {
        endDrop();
        element.hidden = false;
      },
    });
    return item;
  }

  /** The lost steps stay where they are. */
  function takeOut(item: Item): void {
    const at = items.indexOf(item);
    if (at < 0) return;
    items.splice(at, 1);
    const next = items[at];
    if (next) next.lost.unshift(...item.lost);
    else lostAtEnd.unshift(...item.lost);
    item.lost = [];
  }

  /** Puts a tile into the chain at this position. */
  function place(item: Item, index: number): void {
    items.splice(index, 0, item);
    changed();
    updateOnline();
  }

  // Dropping. The places are measured once: the gap moves the tiles, and measuring again would
  // make it jump back and forth.

  /** `line`: as wide as the tile or its stack, as high as the line of the row it is in. */
  let boxes: { tile: DOMRect; holder: DOMRect; line: DOMRect }[] = [];
  let others: Item[] = [];
  let dropped: Step;

  /** What stands in the row for this tile: itself, or the stack it is in. */
  const holderOf = ({ element }: Item) =>
    element.parentElement === row ? element : (element.parentElement as HTMLElement);

  /** Measures the tiles a dragged one can be dropped between. */
  function beginDrop(rest: Item[], step: Step): void {
    others = rest;
    dropped = step;
    const holders = rest.map((item) => holderOf(item).getBoundingClientRect());
    // Whatever is in one line has the same middle.
    const middle = ({ top, bottom }: DOMRect) => (top + bottom) / 2;
    boxes = rest.map(({ element }, i) => {
      const holder = holders[i] as DOMRect;
      const inLine = holders.filter((it) => Math.abs(middle(it) - middle(holder)) < 2);
      const height = Math.max(...inLine.map((it) => it.height));
      const line = new DOMRect(holder.x, middle(holder) - height / 2, holder.width, height);
      return { tile: element.getBoundingClientRect(), holder, line };
    });
  }

  /** Shows where the tile would go; undefined if it is not over the row. */
  function showDrop(x: number, y: number): number | undefined {
    const area = row.getBoundingClientRect();
    const inside =
      x >= area.left && x <= area.right && y >= area.top - SNAP && y <= area.bottom + SNAP;
    if (!inside) {
      gap.remove();
      return undefined;
    }
    const passed = ({ left, right, top, bottom }: DOMRect) =>
      bottom < y || (top <= y && (left + right) / 2 < x);
    // Inside a stack its tiles count, everywhere else the stack as a whole.
    const isOver = ({ left, right, top, bottom }: DOMRect) =>
      left <= x && x <= right && top <= y && y <= bottom;
    const index = boxes.filter(({ tile, holder, line }) =>
      passed(isOver(holder) ? tile : line),
    ).length;
    showGap(index);
    return index;
  }

  /** Shows the gap where the tile will be: in a stack if it acts together with that one. */
  function showGap(index: number): void {
    const [previous, next] = [others[index - 1], others[index]];
    const steps = others.map((item) => variantOf(item).step);
    steps.splice(index, 0, dropped);
    const group = places.stacked
      ? (simultaneous(steps, manifest).find((it) => it.includes(index)) ?? [])
      : [];
    const place = (at: Element, where: "beforebegin" | "afterend") => {
      const there = where === "afterend" ? at.nextElementSibling : at.previousElementSibling;
      if (there !== gap) at.insertAdjacentElement(where, gap);
    };
    if (previous && group.includes(index - 1)) place(previous.element, "afterend");
    else if (next && group.includes(index + 1)) place(next.element, "beforebegin");
    else place(previous ? holderOf(previous) : flag, "afterend");
  }

  /** Removes the gap and hides the bin. */
  function endDrop(): void {
    gap.remove();
    bin.hidden = true;
    bin.classList.remove("bc-open");
  }

  // The shelf

  const several = groups.length > 2;
  const shelf = h(
    "div",
    { class: "bc-shelf" },
    ...groups.map(({ device, kinds }) => {
      const tiles = kinds.map(createShelfTile);
      const group = h("div", { class: "bc-group" }, ...tiles);
      if (device && several) {
        group.prepend(h("div", { class: "bc-owner" }, image(device.picture)));
      }
      return group;
    }),
  );

  /** A tile of the shelf: a tap adds it at the end of the chain, dragging puts it anywhere. */
  function createShelfTile(kind: Kind): HTMLElement {
    const variant = kind.variants[0] as Variant;
    const element = h("button", { type: "button", class: "bc-tile" });
    fill(element, kind, variant);
    const isFull = () => !fits({ steps: [...chain().steps, variant.step], count });
    const add = (index: number) => {
      const item = createItem(kind, 0);
      place(item, index);
      item.element.scrollIntoView({ block: "nearest" });
      replay(item.element, "bc-tapped");
      say(textOf(variant));
      attempt(item.element, variant);
    };
    dragger.add(element, {
      tap() {
        if (recorder) performNow(element, variant.step);
        else if (isFull()) replay(element, "bc-shake");
        else add(items.length);
      },
      start() {
        if (recorder || isFull()) return false;
        beginDrop([...items], variant.step);
        return true;
      },
      move: (x, y) => void showDrop(x, y),
      drop(x, y) {
        const target = showDrop(x, y);
        endDrop();
        if (target !== undefined) add(target);
      },
      cancel: endDrop,
    });
    return element;
  }

  // Recording: whatever is done by hand becomes the chain.

  /** Tells the recorder about an action sent by hand. The result takes it back if it failed. */
  function sending(action: ImmediateAction): () => void {
    if (!recorder) return () => undefined;
    if (recorder.empty) {
      // Only now: who changes their mind before keeps the recording that was here.
      count = 1;
      showCount();
    }
    return recorder.add(action);
  }

  /** While recording the tiles on the shelf are buttons that act at once. */
  function performNow(element: HTMLElement, step: Step): void {
    if (step.op === "wait") return;
    if (step.op.startsWith("motor.")) drive?.halt();
    replay(element, "bc-tapped");
    const undo = sending(step as ImmediateAction);
    runtime.perform(step as ImmediateAction).catch(() => {
      undo();
      replay(element, "bc-shake");
    });
  }

  /** Starts a recording, in an empty place if this one holds a chain somebody built. */
  function startRecording(): void {
    const { steps } = chain();
    const isFree = steps.length === 0 || isRecorded(steps);
    // A chain that somebody built is never replaced: then it goes to an empty place.
    if (!isFree || lostAtEnd.length > 0) {
      const empty = PLACES.find((place) => !places.isFilled(place));
      if (empty === undefined) {
        replay(camera, "bc-shake");
        return;
      }
      places.choose(empty);
    }
    say(icons.get("record").text);
    const tried = tryout.finish();
    recorder = new Recorder(manifest, (steps) => fits({ steps, count: 1 }));
    if (runtime.run.state === "running") {
      runtime.request({ t: "program.stop" }).catch(() => undefined);
    } else {
      // Someone drives already.
      for (const { role, caps } of manifest.devices) {
        const speed = Number(runtime.values(role).motor ?? 0);
        if (!caps.motor || speed === 0 || tried.includes(role) || !runtime.isOnline(role)) continue;
        const dir = speed < 0 && { dir: "rev" as const };
        sending({ op: "motor.run", dev: role, speed: Math.abs(speed), ...dir });
      }
    }
    recordingTimer = setInterval(showRecording, RECORDING_MS);
    showIsRecording();
  }

  /** Shows whether a recording runs and locks the chain meanwhile. */
  function showIsRecording(): void {
    camera.setAttribute("aria-pressed", String(recorder !== undefined));
    row.classList.toggle("bc-recording", recorder !== undefined);
    shelf.classList.toggle("bc-recording", recorder !== undefined);
    for (const { element } of items) element.inert = recorder !== undefined;
    arrow.inert = recorder !== undefined;
    showClear();
  }

  /** Shows what has been recorded so far; ends the recording once it no longer fits. */
  function showRecording(): void {
    if (!recorder || recorder.empty) return;
    const steps = recorder.steps();
    if (!steps) {
      finishRecording();
      return;
    }
    if (JSON.stringify(steps) === JSON.stringify(chain().steps)) return;
    showSteps(steps);
    changed({ save: false });
    showIsRecording();
    items.at(-1)?.element.scrollIntoView({ block: "nearest" });
  }

  /** `stopped`: the motors are standing already, or nobody can reach them. */
  function finishRecording(stopped = false): void {
    if (!recorder) return;
    const done = recorder;
    recorder = undefined;
    clearInterval(recordingTimer);
    if (done.empty) {
      // Nothing worked, or nothing was done: what was here before stays.
      showChain(places.chain);
    } else {
      drive?.halt();
      const steps = done.finish();
      // First of all: building the tiles takes time, and the motor would run longer than recorded.
      if (!stopped) for (const dev of done.running()) tryout.stop(dev);
      showSteps(steps);
      changed();
    }
    showIsRecording();
    updateOnline();
  }

  // Running

  /** The flag: sends the chain to the device and runs it. */
  function start(): void {
    finishRecording();
    say(icons.get("start").text);
    if (items.length === 0) {
      replay(flag, "bc-shake");
      return;
    }
    replay(flag, "bc-tapped");
    tryout.finish();
    drive?.halt();
    const program = chainProgram(chain());
    started = places.started = JSON.stringify(program);
    position = -1;
    changed();
    // Rejected only if the device is not reachable or has become another one meanwhile.
    try {
      const data = finishProgram(program, manifest);
      places.request({ t: "program.run", data }).catch(() => replay(flag, "bc-shake"));
    } catch {
      replay(flag, "bc-shake");
    }
  }

  /** `report`: the device said something new; otherwise the chain on the screen changed. */
  function showRun({ state, program, rules, failed }: Run, report: boolean): void {
    const now = chain();
    const running = state === "running";
    flag.setAttribute("aria-pressed", String(running));
    // Started here, or from the storage of the device.
    const isOurs =
      program === undefined
        ? started === JSON.stringify(chainProgram(now))
        : program === programOf(places.place) &&
          !places.chain.unsaved &&
          lostAtEnd.length === 0 &&
          items.every(({ lost }) => lost.length === 0);
    PLACES.forEach((place, i) =>
      placeTiles[i]?.classList.toggle("bc-running", running && program === programOf(place)),
    );
    const elements = [...items.map(({ element }) => element), arrow];
    const index =
      running && isOurs ? chainIndex(now, rules.find(({ rule }) => rule === 0)?.path) : undefined;
    elements.forEach((element, i) => element.classList.toggle("bc-active", i === index));

    const failures = isOurs ? failed.map(({ path }) => chainIndex(now, path)) : [];
    items.forEach(({ element }, i) => element.classList.toggle("bc-failed", failures.includes(i)));

    if (!report) return;
    if (isOurs && position !== undefined) {
      const moved = index !== undefined && index !== position;
      const passed = moved ? stepsBetween(items.length, position, index) : [];
      // The end: the steps after the last wait are still to be shown. If there is time between
      // them, the chain was stopped.
      const rest = running ? [] : stepsBetween(items.length, position, items.length);
      const restSteps = rest.flatMap((i) => now.steps[i] ?? []);
      if (position < items.length && runAtOnce(restSteps, manifest)) {
        passed.push(...rest);
      }
      for (const i of passed) {
        const element = elements[i];
        if (element) replay(element, "bc-flash");
      }
    }
    if (index !== undefined) position = index;
    else if (!running) position = undefined;
  }

  /** Greys out the tiles of devices that are not reachable. */
  function updateOnline(): void {
    for (const tile of element.querySelectorAll<HTMLElement>("[data-dev]")) {
      tile.classList.toggle("bc-offline", !runtime.isOnline(tile.dataset.dev ?? ""));
    }
  }

  // The places

  const placeTiles = PLACES.map((place) => {
    const picture = icons.get(`count-${place}`);
    const tile = h(
      "button",
      { type: "button", class: "bc-tile bc-place", "aria-label": picture.text },
      image({ picture }),
    );
    tile.addEventListener("click", () => {
      say(picture.text);
      replay(tile, "bc-tapped");
      finishRecording();
      tryout.finish();
      places.choose(place);
    });
    return tile;
  });

  /** Shows which place is chosen and which ones are filled or not saved yet. */
  function showPlaces(): void {
    PLACES.forEach((place, i) => {
      const tile = placeTiles[i];
      tile?.setAttribute("aria-pressed", String(place === places.place));
      tile?.classList.toggle("bc-filled", places.isFilled(place));
      tile?.classList.toggle("bc-unsaved", places.isUnsaved(place));
    });
    row.inert = shelf.inert = places.locked;
    showClear();
    showRun(runtime.run, false);
  }

  /** Shows a stored chain in place of the present one. */
  function showChain(chain: StoredChain): void {
    count = chain.count;
    showCount();
    showSteps(chain.steps);
    changed({ save: false });
    updateOnline();
    showPlaces();
  }

  /** Builds the tiles for these steps. Steps without a matching tile are kept but not shown. */
  function showSteps(all: readonly unknown[]): void {
    dragger.cancel();
    items.length = 0;
    lostAtEnd = [];
    for (const step of all) {
      const found = findVariant(groups, step);
      if (!found || !fits({ steps: [...steps(), variantOf(found).step], count })) {
        lostAtEnd.push(step);
        continue;
      }
      const item = createItem(found.kind, found.index);
      item.lost = lostAtEnd;
      lostAtEnd = [];
      items.push(item);
    }
  }
  const steps = () => chain().steps;

  const element = h(
    "div",
    { class: "bc-level1" },
    h("div", { class: "bc-places" }, ...placeTiles, view, ...(canRecord ? [camera] : []), clear),
    row,
    h("div", { class: "bc-lower" }, shelf, bin),
  );
  showView();
  showChain(places.chain);
  void places.synchronize();

  const ends = [
    onResize(element, fitShelf),
    onResize(row, fitChain),
    runtime.on("run", (run) => showRun(run, true)),
    runtime.on("stop", () => finishRecording(true)),
    runtime.on("status", () => finishRecording(true)),
    runtime.on("manifest", updateOnline),
    runtime.on("state", ({ key }) => {
      if (key === "online") updateOnline();
    }),
  ];
  return {
    element,
    ...(drive && { bar: drive.element }),
    destroy() {
      finishRecording();
      drive?.destroy();
      for (const end of ends) end();
      places.destroy();
      dragger.cancel();
      tryout.finish();
    },
  };
}
