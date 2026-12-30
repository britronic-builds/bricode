import type { Level, Manifest } from "./core";
import { fillScreen } from "./fullscreen";
import { LEVELS, type LevelView } from "./levels";
import { createGate } from "./parent/gate";
import {
  createParent,
  maxLevel,
  shownLevel,
  type ParentPage,
  type ParentView,
} from "./parent/parent";
import { TEXTS } from "./parent/texts";
import { Preferences } from "./preferences";
import type { Runtime } from "./runtime";
import "./style.css";
import { baseIconset } from "./ui/base-iconset";
import { h, replay } from "./ui/dom";
import { fetchIconset, Icons, image, type Iconset } from "./ui/icons";
import { Speech } from "./ui/speech";

export interface EditorOptions {
  /** The device, or something that behaves like one. The editor connects and closes it. */
  runtime: Runtime;
  /** Finds the project's icon set. Default: the directory `iconsets/<name>/` next to the page. */
  loadIconset?: (name: string) => Promise<Iconset | undefined>;
  /** Pages of the project in the parent area. */
  parentPages?: readonly ParentPage[];
}

export interface Editor {
  destroy(): void;
}

/** Fills `root` with the editor. */
export function mountEditor(root: HTMLElement, options: EditorOptions): Editor {
  const { runtime, parentPages = [] } = options;
  const loadIconset =
    options.loadIconset ?? ((name: string) => fetchIconset(name, `iconsets/${name}`));
  const speech = new Speech();
  const preferences = new Preferences(runtime, () => refresh());

  let projectSet: Iconset | undefined;
  /** Name of the set that is loaded or on its way. */
  let wantedSet: string | undefined;
  let view: LevelView | undefined;
  /** Driving by hand instead of the chosen level, until someone taps again. */
  let byHand = false;
  /** What the adults chose, as far as it exists. `byHand` ends when it changes. */
  let chosenLevel: Level = 0;
  /** What `view` was made from. */
  let viewKey = "";
  let parent: ParentView | undefined;
  let icons: Icons;
  let destroyed = false;

  const makeIcons = () =>
    new Icons(projectSet ? [projectSet, baseIconset] : [baseIconset], preferences.lang);
  icons = makeIcons();
  const base = new Icons([baseIconset], "en");

  const gate = createGate(base.get("lock"), openParent);
  const stop = h(
    "button",
    { type: "button", class: "bc-stop" },
    image({ picture: base.get("stop") }),
  );
  // Not "click": the finger may move a little when it has to be quick.
  let pressed = false;
  stop.addEventListener("pointerdown", () => {
    pressed = true;
    stopAll();
  });
  // Keyboards and assistive technologies click without a pointer.
  stop.addEventListener("click", ({ detail }) => {
    if (detail === 0 || !pressed) stopAll();
    pressed = false;
  });
  stop.addEventListener("keydown", (event) => {
    if (event.repeat) event.preventDefault();
  });
  stop.addEventListener("contextmenu", (event) => event.preventDefault());

  const swap = h("button", { type: "button", class: "bc-tile bc-swap", hidden: true });
  swap.addEventListener("click", () => {
    byHand = !byHand;
    replay(swap, "bc-tapped");
    speech.say(icons.get(`level-${byHand ? 0 : chosenLevel}`).text, preferences.lang);
    refresh();
  });

  const main = h("main", {});
  const waiting = h("div", { class: "bc-waiting", role: "img" });
  const bar = h("div", { class: "bc-bar" }, gate.locks[0], stop, swap, gate.locks[1]);
  const element = h(
    "div",
    { class: "bricode" },
    h("div", { class: "bc-stage" }, main, waiting),
    bar,
  );

  function stopAll(): void {
    runtime.stop();
    replay(stop, "bc-tapped");
    speech.say(icons.get("stop").text, preferences.lang);
  }

  function openParent(): void {
    if (parent) return;
    speech.enabled = false;
    parent = createParent({
      runtime,
      preferences,
      speech,
      icons,
      pages: parentPages,
      close: closeParent,
    });
    element.querySelector(".bc-stage")?.append(parent.element);
    refresh();
    parent.element.querySelector("button")?.focus({ preventScroll: true });
  }

  function closeParent(): void {
    parent?.destroy();
    parent?.element.remove();
    parent = undefined;
    refresh();
  }

  /** Brings everything on the screen in line with runtime and preferences. */
  function refresh(): void {
    if (destroyed) return;
    const { status, manifest } = runtime;
    const { lang } = preferences;
    speech.enabled = preferences.speech && !parent;
    if (icons.lang !== lang) icons = makeIcons();
    element.lang = lang;
    gate.setLabel(TEXTS[lang].unlock);
    stop.setAttribute("aria-label", icons.get("stop").text);

    if (manifest) requestIconset(manifest);
    // Until the icon set is there, `view` may still belong to the previous manifest.
    const complete = manifest !== undefined && projectSet?.name === wantedSet;
    if (complete) showLevel(manifest);

    const shown = status === "ready" && complete && view !== undefined;
    waiting.hidden = shown;
    // The cover keeps fingers away, but not a keyboard.
    main.inert = !shown || parent !== undefined;
    swap.inert = main.inert;
    if (view?.bar) view.bar.inert = main.inert;
    if (!shown) {
      const picture = icons.get(status === "incompatible" ? "help-adult" : "connecting");
      waiting.replaceChildren(image({ picture }));
      waiting.setAttribute("aria-label", picture.text);
    }
    waiting.classList.toggle("bc-searching", status !== "incompatible");
    parent?.update(icons);
  }

  function requestIconset({ project: { iconset } }: Manifest): void {
    if (iconset === wantedSet) return;
    wantedSet = iconset;
    projectSet = undefined;
    icons = makeIcons();
    if (iconset === undefined) return;
    void loadIconset(iconset)
      .catch(() => undefined)
      .then((loaded) => {
        if (wantedSet !== iconset) return;
        // Without the set the pictures of the capabilities have to do.
        projectSet = loaded ?? { name: iconset, index: { v: 1, icons: {} }, url: () => "" };
        icons = makeIcons();
        refresh();
      });
  }

  function showLevel(manifest: Manifest): void {
    const chosen = shownLevel(preferences.level, maxLevel(runtime));
    if (chosen !== chosenLevel) byHand = false;
    chosenLevel = chosen;
    const level = byHand ? 0 : chosen;
    showSwap();
    // The same manifest again must not take a tile away from under a finger.
    const key = JSON.stringify([level, preferences.lang, manifest]);
    if (key === viewKey) return;
    viewKey = key;
    view?.destroy();
    view?.bar?.remove();
    view = LEVELS[level]?.({
      runtime,
      manifest,
      icons,
      say: (text) => speech.say(text, preferences.lang),
    });
    main.replaceChildren(...(view ? [view.element] : []));
    if (view?.bar) gate.locks[0].after(view.bar);
    main.dataset.level = String(level);
  }

  /** The button shows where it leads: to driving by hand, or back to the chosen level. */
  function showSwap(): void {
    swap.hidden = chosenLevel === 0;
    const picture = icons.get(`level-${byHand ? chosenLevel : 0}`);
    swap.replaceChildren(image({ picture }));
    swap.setAttribute("aria-label", picture.text);
  }

  const ends = [
    fillScreen(),
    // After "manifest" always comes "status", but only if it changed.
    runtime.on("manifest", refresh),
    runtime.on("status", refresh),
  ];
  root.replaceChildren(element);
  refresh();
  runtime.connect();

  return {
    destroy() {
      destroyed = true;
      for (const end of ends) end();
      preferences.destroy();
      gate.destroy();
      view?.destroy();
      parent?.destroy();
      runtime.close();
      element.remove();
    },
  };
}
