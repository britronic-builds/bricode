import {
  CHAIN_COUNTS,
  finishProgram,
  LIMITS,
  rowsProgram,
  type ChainCount,
  type Row,
  type Run,
  type Step,
} from "../../core";
import { h, replay, setChildren } from "../../ui/dom";
import { onResize, tileSizes } from "../../ui/fit";
import { image } from "../../ui/icons";
import { Dragger } from "../level1/drag";
import { createDrive } from "../level1/drive";
import { createPlaceBar } from "../level1/place-bar";
import { Places, programOf } from "../level1/places";
import { RowLight } from "../level1/row-light";
import { createStack, createViewButton, DropRow, inStacks, type RowTile } from "../level1/stacks";
import type { StoredProgram, StoredRow } from "../level1/storage";
import { createShelf, fillStep, fillTile, fitShelf, TIGHT } from "../level1/tile-view";
import {
  findTrigger,
  findVariant,
  groupsOf,
  textOf,
  triggersOf,
  type Kind,
  type TriggerKind,
  type TriggerVariant,
  type Variant,
} from "../level1/tiles";
import { Tryout } from "../level1/tryout";
import type { LevelContext, LevelView } from "../level";

/** More than a child can keep in mind, and what still fits on a tablet with some scrolling. */
const MAX_ROWS = 8;
const MAX_TILES = 48;
/** Largest size of the tiles in the rows. */
const LARGEST = 96;
/** The part of the height that the shelf may take; the rest is for the rows. */
const SHELF_SHARE = 0.42;
/** How far beside the rows a tile still snaps in. */
const SNAP = 24;

/** One tile of a row. */
interface Item extends RowTile {
  kind: Kind;
  index: number;
  /** Steps in front of this one whose device is missing at the moment. They are only kept. */
  lost: unknown[];
}

/** A row on the screen: when the trigger fires, the device goes through the tiles. */
interface Line {
  trigger: { kind: TriggerKind; index: number };
  items: Item[];
  count: ChainCount;
  /** As in Item, behind the last one. */
  lostAtEnd: unknown[];
  element: HTMLElement;
  /** The tile of the trigger. */
  head: HTMLElement;
  arrow: HTMLElement;
  light: RowLight;
  /** The device reported it as running. */
  isRunning: boolean;
}

/** Where a tile would be dropped. */
interface Target {
  line: Line;
  index: number;
}

const variantOf = ({ kind, index }: Pick<Item, "kind" | "index">) =>
  kind.variants[index] as Variant;
const stepsOf = (items: readonly Item[]) => items.map((item) => variantOf(item).step);
const triggerOf = ({ trigger: { kind, index } }: Line) => kind.variants[index] as TriggerVariant;
const isStartLine = (line: Line) => triggerOf(line).when.type === "start";
const isWhole = ({ items, lostAtEnd }: Line) =>
  lostAtEnd.length === 0 && items.every(({ lost }) => lost.length === 0);

/** Level 2, when-then: several rows, each of which begins with what has to happen first. */
export function createLevel2(context: LevelContext): LevelView {
  const { runtime, manifest, icons, say } = context;
  const groups = groupsOf(manifest, icons, 2);
  const triggers = triggersOf(manifest, icons);
  const tryout = new Tryout(runtime);
  const drive = createDrive(
    context,
    (role) => tryout.release(role),
    () => () => undefined,
  );
  const dragger = new Dragger();
  const places = new Places(runtime, manifest, { load: showProgram, update: showPlaces });

  const lines: Line[] = [];
  /** The row that gets the tiles tapped on the shelf. */
  let current: Line | undefined;
  /** Rows whose trigger no device offers at the moment. They are only kept. */
  let lostRows: StoredRow[] = [];
  /** The program that was started last, as text: only for this one the light is right. */
  let { started } = places;

  // The rows

  const area = h("div", { class: "bc-rows" });
  const gap = h("div", { class: "bc-gap" });
  const rowGap = h("div", { class: "bc-row-gap" });
  const bin = h("div", { class: "bc-bin", hidden: true }, image({ picture: icons.get("bin") }));
  const run = h(
    "button",
    { type: "button", class: "bc-tile bc-run", "aria-label": icons.get("start").text },
    image({ picture: icons.get("start") }),
  );
  run.addEventListener("click", () => start(run));
  // One after the other, or what happens at the same time on top of each other.
  const view = createViewButton({ places, icons, say }, () => {
    dragger.cancel();
    lines.forEach(arrange);
    fitRows();
  });

  /** Brings the tiles of a row in line with its items. Tiles that are in place do not move. */
  function arrange({ element, head, items, arrow }: Line): void {
    element.classList.toggle("bc-stacked", places.stacked);
    const tiles = places.stacked
      ? inStacks(items, stepsOf(items), manifest)
      : items.map((item) => item.element);
    setChildren(element, [head, ...tiles, arrow]);
  }

  /** The rows as they are on the screen. */
  const rows = (): Row[] =>
    lines.map((line) => ({
      when: triggerOf(line).when,
      steps: stepsOf(line.items),
      count: line.count,
    }));

  /** Only a program the device accepts can be built, so that nothing has to be refused later. */
  function fits(next: readonly Row[]): boolean {
    const { rules, steps, bytes } = runtime.hello?.limits ?? LIMITS;
    const tiles = next.reduce((sum, row) => sum + row.steps.length, 0);
    const text = JSON.stringify(rowsProgram(next.map((row) => ({ ...row, count: "forever" }))));
    return (
      next.length <= Math.min(MAX_ROWS, rules) &&
      // Every repeat arrow is a step, too.
      tiles <= Math.min(MAX_TILES, steps - next.length) &&
      new TextEncoder().encode(text).length <= bytes
    );
  }

  /** Whether one more of these tiles fits into this row. */
  const hasRoom = (target: Line | undefined, { step }: Variant) =>
    target !== undefined &&
    fits(
      rows().map((row, i) => (lines[i] === target ? { ...row, steps: [...row.steps, step] } : row)),
    );

  /** After every change: fits the tiles, stores the program and updates the lights. */
  function changed({ save = true } = {}): void {
    // There is always a row to put something into.
    if (lines.length === 0) lines.push(createLine({ kind: triggers[0] as TriggerKind, index: 0 }));
    if (!current || !lines.includes(current)) current = lines[0];
    setChildren(
      area,
      lines.map(({ element }) => element),
    );
    for (const line of lines) {
      arrange(line);
      line.element.classList.toggle("bc-current", line === current);
    }
    fitRows();
    if (save) {
      const kept = lines.map((line): StoredRow => ({
        when: triggerOf(line).when,
        steps: [
          ...line.items.flatMap((item) => [...item.lost, variantOf(item).step]),
          ...line.lostAtEnd,
        ],
        count: line.count,
      }));
      places.change([...kept, ...lostRows]);
    }
    showRun(runtime.run, false);
    updateOnline();
  }

  /** Tiles as large as possible with all rows in view. */
  function fitRows(): void {
    if (area.clientHeight === 0) return;
    for (const size of tileSizes(LARGEST)) {
      area.style.setProperty("--chain-tile", `${size}px`);
      area.classList.toggle("bc-many", size <= TIGHT);
      if (area.scrollHeight <= area.clientHeight) return;
    }
  }

  function choose(line: Line): void {
    current = line;
    for (const { element } of lines)
      element.classList.toggle("bc-current", element === line.element);
  }

  /** Lets the device do what the tile says; the tile shakes if that fails. */
  const attempt = (element: HTMLElement, variant: Variant) => {
    tryout.perform(variant.step).catch(() => replay(element, "bc-shake"));
  };

  /** A row without steps. */
  function createLine(trigger: Line["trigger"]): Line {
    const head = h("button", { type: "button", class: "bc-tile bc-when" });
    const arrow = h("button", { type: "button", class: "bc-tile bc-repeat" });
    const line: Line = {
      trigger,
      items: [],
      count: 1,
      lostAtEnd: [],
      element: h("div", { class: "bc-chain bc-line" }, head, arrow),
      head,
      arrow,
      light: new RowLight(manifest),
      isRunning: false,
    };
    fillTile(head, trigger.kind, triggerOf(line), icons);
    // Also beside the tiles.
    line.element.addEventListener("pointerdown", () => choose(line));
    arrow.addEventListener("click", () => {
      choose(line);
      line.count = CHAIN_COUNTS[(CHAIN_COUNTS.indexOf(line.count) + 1) % CHAIN_COUNTS.length] ?? 1;
      showCount(line);
      changed();
      replay(arrow, "bc-tapped");
      say(icons.get(`count-${line.count}`).text);
    });
    const remove = () => {
      lines.splice(lines.indexOf(line), 1);
      changed();
    };
    head.addEventListener("keydown", (event) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      remove();
      current?.head.focus();
    });
    dragger.add(head, {
      tap() {
        choose(line);
        if (isStartLine(line)) {
          start(head);
          return;
        }
        trigger.index = (trigger.index + 1) % trigger.kind.variants.length;
        fillTile(head, trigger.kind, triggerOf(line), icons);
        changed();
        replay(head, "bc-tapped");
        say(textOf(triggerOf(line)));
      },
      start() {
        bin.hidden = false;
        line.element.classList.add("bc-lifted");
        return true;
      },
      move(x, y) {
        bin.classList.toggle("bc-open", showRowDrop(x, y) === undefined);
      },
      drop(x, y) {
        const index = showRowDrop(x, y);
        endDrop();
        line.element.classList.remove("bc-lifted");
        if (index === undefined) {
          remove();
          return;
        }
        const from = lines.indexOf(line);
        lines.splice(from, 1);
        lines.splice(index > from ? index - 1 : index, 0, line);
        changed();
      },
      cancel() {
        endDrop();
        line.element.classList.remove("bc-lifted");
      },
    });
    showCount(line);
    return line;
  }

  /** Shows on the arrow how often the row runs. */
  function showCount({ arrow, count }: Line): void {
    const picture = icons.get("repeat");
    const times = icons.get(`count-${count}`);
    arrow.replaceChildren(
      image({ picture }),
      h("span", { class: "bc-values" }, image({ picture: times })),
    );
    arrow.setAttribute("aria-label", `${picture.text}: ${times.text}`);
    arrow.dataset.count = String(count);
  }

  const lineOf = (item: Item) => lines.find(({ items }) => items.includes(item));

  /** A tile of a row: a tap shows its next variant, dragging moves it or throws it away. */
  function createItem(kind: Kind, index: number): Item {
    const element = h("button", { type: "button", class: "bc-tile" });
    const item: Item = { kind, index, element, lost: [], stack: createStack() };
    fillStep(element, kind, variantOf(item), icons);
    const remove = () => {
      takeOut(item);
      changed();
    };
    element.addEventListener("keydown", (event) => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const line = lineOf(item);
      const next = line?.items[line.items.indexOf(item) + 1]?.element ?? line?.arrow;
      remove();
      next?.focus();
    });
    dragger.add(element, {
      tap() {
        const before = item.index;
        item.index = (before + 1) % kind.variants.length;
        if (!fits(rows())) item.index = before;
        const variant = variantOf(item);
        fillStep(element, kind, variant, icons);
        changed();
        replay(element, "bc-tapped");
        say(textOf(variant));
        attempt(element, variant);
      },
      start() {
        bin.hidden = false;
        element.hidden = true;
        beginDrop(variantOf(item).step, item);
        return true;
      },
      move(x, y) {
        bin.classList.toggle("bc-open", showDrop(x, y) === undefined);
      },
      drop(x, y) {
        const target = showDrop(x, y);
        endDrop();
        element.hidden = false;
        if (!target) {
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
    const line = lineOf(item);
    if (!line) return;
    const at = line.items.indexOf(item);
    line.items.splice(at, 1);
    (line.items[at]?.lost ?? line.lostAtEnd).unshift(...item.lost);
    item.lost = [];
  }

  function place(item: Item, { line, index }: Target): void {
    line.items.splice(index, 0, item);
    current = line;
    changed();
  }

  // Dropping

  let measured: { line: Line; top: number; row: DropRow }[] = [];
  let dropped: Step;

  /** Measures the tiles that one with this step can be dropped between. */
  function beginDrop(step: Step, dragged?: Item): void {
    dropped = step;
    measured = lines.map((line) => {
      const { element, head } = line;
      const items = line.items.filter((item) => item !== dragged);
      return {
        line,
        top: element.getBoundingClientRect().top,
        row: new DropRow(element, head, items, stepsOf(items), manifest),
      };
    });
  }

  function isOverRows(x: number, y: number): boolean {
    const { left, right, top, bottom } = area.getBoundingClientRect();
    return x >= left && x <= right && y >= top - SNAP && y <= bottom + SNAP;
  }

  /** Shows where the tile would go; undefined if it is not over the rows. */
  function showDrop(x: number, y: number): Target | undefined {
    // Between two rows the upper one counts, below the last one the last.
    const over = measured.filter(({ top }) => top <= y).at(-1) ?? measured[0];
    if (!over || !isOverRows(x, y)) {
      gap.remove();
      return undefined;
    }
    const { line, row } = over;
    const index = row.indexAt(x, y);
    row.showGap(gap, index, dropped, places.stacked);
    return { line, index };
  }

  /** Shows between which rows a trigger would go; undefined if it is not over the rows. */
  function showRowDrop(x: number, y: number): number | undefined {
    if (!isOverRows(x, y)) {
      rowGap.remove();
      return undefined;
    }
    // The line itself takes no space, so nothing moves.
    const index = lines.filter(({ element }) => {
      const { top, bottom } = element.getBoundingClientRect();
      return (top + bottom) / 2 < y;
    }).length;
    const next = lines[index]?.element ?? null;
    if (rowGap.parentElement !== area || rowGap.nextElementSibling !== next) {
      area.insertBefore(rowGap, next);
    }
    return index;
  }

  /** Removes the gaps and hides the bin. */
  function endDrop(): void {
    gap.remove();
    rowGap.remove();
    bin.hidden = true;
    bin.classList.remove("bc-open");
  }

  // The shelf

  const shelf = createShelf(groups, createShelfTile);
  shelf.prepend(h("div", { class: "bc-group bc-triggers" }, ...triggers.map(createShelfTrigger)));

  /** A trigger of the shelf: a tap adds a row at the end, dragging puts it between others. */
  function createShelfTrigger(kind: TriggerKind): HTMLElement {
    const element = h("button", { type: "button", class: "bc-tile bc-when" });
    const variant = kind.variants[0] as TriggerVariant;
    fillTile(element, kind, variant, icons);
    const isFull = () => !fits([...rows(), { when: variant.when, steps: [], count: 1 }]);
    const add = (index: number) => {
      const line = createLine({ kind, index: 0 });
      lines.splice(index, 0, line);
      current = line;
      changed();
      line.element.scrollIntoView({ block: "nearest" });
      replay(line.head, "bc-tapped");
      say(textOf(variant));
    };
    dragger.add(element, {
      tap() {
        if (isFull()) replay(element, "bc-shake");
        else add(lines.length);
      },
      start: () => !isFull(),
      move: (x, y) => void showRowDrop(x, y),
      drop(x, y) {
        const index = showRowDrop(x, y);
        endDrop();
        if (index !== undefined) add(index);
      },
      cancel: endDrop,
    });
    return element;
  }

  /** A tile of the shelf: a tap adds it to the chosen row, dragging puts it anywhere. */
  function createShelfTile(kind: Kind): HTMLElement {
    const variant = kind.variants[0] as Variant;
    const element = h("button", { type: "button", class: "bc-tile" });
    fillStep(element, kind, variant, icons);
    const add = (target: Target) => {
      const item = createItem(kind, 0);
      place(item, target);
      item.element.scrollIntoView({ block: "nearest" });
      replay(item.element, "bc-tapped");
      say(textOf(variant));
      attempt(item.element, variant);
    };
    dragger.add(element, {
      tap() {
        if (current && hasRoom(current, variant)) {
          add({ line: current, index: current.items.length });
        } else {
          replay(element, "bc-shake");
        }
      },
      start() {
        if (!hasRoom(current, variant)) return false;
        beginDrop(variant.step);
        return true;
      },
      move: (x, y) => void showDrop(x, y),
      drop(x, y) {
        const target = showDrop(x, y);
        endDrop();
        if (target) add(target);
      },
      cancel: endDrop,
    });
    return element;
  }

  // Running

  /** Sends all rows to the device. Those with a trigger then wait for it. */
  function start(tapped: HTMLElement): void {
    say(icons.get("start").text);
    if (lines.every(({ items }) => items.length === 0)) {
      replay(tapped, "bc-shake");
      return;
    }
    replay(tapped, "bc-tapped");
    tryout.finish();
    drive?.halt();
    const program = rowsProgram(rows());
    started = places.started = JSON.stringify(program);
    for (const line of lines) if (isStartLine(line)) line.light.begin();
    // Rejected only if the device is not reachable or has become another one meanwhile.
    try {
      const data = finishProgram(program, manifest);
      places.request({ t: "program.run", data }).catch(() => replay(tapped, "bc-shake"));
    } catch {
      replay(tapped, "bc-shake");
    }
  }

  /** `isNews`: the device said something new; otherwise the rows on the screen changed. */
  function showRun(message: Run, isNews: boolean): void {
    const { state, program, rules, failed } = message;
    run.setAttribute("aria-pressed", String(state === "running"));
    placeBar.showRun(message);
    // Started here, or from the storage of the device.
    const isOurs =
      program === undefined
        ? started === JSON.stringify(rowsProgram(rows()))
        : program === programOf(places.place) &&
          !places.program.unsaved &&
          lostRows.length === 0 &&
          lines.every(isWhole);
    const running = state === "running" && isOurs;
    const all = rows();
    lines.forEach((line, index) => {
      const path = rules.find(({ rule }) => rule === index)?.path;
      // Its trigger has fired just now.
      if (isNews && running && path && !isStartLine(line) && !line.isRunning) line.light.begin();
      line.isRunning = running && path !== undefined;
      const failures = failed.flatMap(({ rule, path: at }) => (rule === index ? [at] : []));
      line.light.show(
        all[index] as Row,
        [...line.items.map(({ element }) => element), line.arrow],
        { running, path, failed: isOurs ? failures : [] },
        isNews,
      );
      line.head.classList.toggle("bc-waiting-for", running && !path && !isStartLine(line));
    });
  }

  /** Greys out the tiles of devices that are not reachable. */
  function updateOnline(): void {
    for (const tile of element.querySelectorAll<HTMLElement>("[data-dev]")) {
      tile.classList.toggle("bc-offline", !runtime.isOnline(tile.dataset.dev ?? ""));
    }
  }

  // The places

  const placeBar = createPlaceBar({ places, icons, say }, () => tryout.finish());

  /** Brings everything in line with the places. */
  function showPlaces(): void {
    placeBar.show();
    area.inert = shelf.inert = run.inert = places.locked;
    showRun(runtime.run, false);
  }

  /** Shows a stored program in place of the present one. */
  function showProgram({ rows: stored }: StoredProgram): void {
    dragger.cancel();
    lines.length = 0;
    current = undefined;
    lostRows = [];
    for (const row of stored) {
      const trigger = findTrigger(triggers, row.when);
      if (!trigger) {
        lostRows.push(row);
        continue;
      }
      const line = createLine(trigger);
      line.count = row.count;
      showCount(line);
      for (const step of row.steps) {
        const found = findVariant(groups, step);
        if (!found) {
          line.lostAtEnd.push(step);
          continue;
        }
        const item = createItem(found.kind, found.index);
        item.lost = line.lostAtEnd;
        line.lostAtEnd = [];
        line.items.push(item);
      }
      lines.push(line);
    }
    changed({ save: false });
    showPlaces();
  }

  const element = h(
    "div",
    { class: "bc-level1 bc-level2" },
    h("div", { class: "bc-places" }, run, ...placeBar.places, view, placeBar.clear),
    area,
    h("div", { class: "bc-lower" }, shelf, bin),
  );
  showProgram(places.program);
  void places.synchronize();

  const ends = [
    onResize(element, () => fitShelf(shelf, element.clientHeight * SHELF_SHARE)),
    onResize(area, fitRows),
    runtime.on("run", (message) => showRun(message, true)),
    runtime.on("manifest", updateOnline),
    runtime.on("state", ({ dev, key, value }) => {
      if (key === "online") updateOnline();
      if (key !== "button") return;
      // Shows which button it is, also while the program does not run.
      for (const line of lines) {
        const { when } = triggerOf(line);
        const isMeant = when.type === "button" && when.dev === dev && when.button === value;
        if (isMeant) replay(line.head, "bc-flash");
      }
    }),
  ];
  return {
    element,
    ...(drive && { bar: drive.element }),
    destroy() {
      drive?.destroy();
      for (const end of ends) end();
      places.destroy();
      dragger.cancel();
      tryout.finish();
    },
  };
}
