import type { Level } from "../core";
import { LEVELS } from "../levels";
import type { Preferences } from "../preferences";
import type { Runtime } from "../runtime";
import { h } from "../ui/dom";
import { image, type Icons, type Lang } from "../ui/icons";
import type { Speech } from "../ui/speech";
import { motorsOf, speedsPage } from "./speeds";
import { TEXTS } from "./texts";

/** A page an embedding project adds: pairing, network, update … */
export interface ParentPage {
  id: string;
  title: Record<Lang, string>;
  /** Fills the empty container. The returned function is called when the page is left. */
  open(container: HTMLElement, context: { runtime: Runtime; lang: Lang }): (() => void) | void;
}

/** What the parent area works with. */
export interface ParentContext {
  runtime: Runtime;
  preferences: Preferences;
  speech: Speech;
  icons: Icons;
  pages: readonly ParentPage[];
  close(): void;
}

/** The parent area on the screen. */
export interface ParentView {
  element: HTMLElement;
  /** Shows the current state. A page of the project stays open. */
  update(icons: Icons): void;
  destroy(): void;
}

const LANGUAGES: Record<Lang, string> = { de: "Deutsch", en: "English" };

/** Builds the parent area: level, language, reading aloud, and the pages of the project. */
export function createParent(context: ParentContext): ParentView {
  const { runtime, preferences, speech, pages, close } = context;
  let { icons } = context;
  let leavePage: (() => void) | void;
  let pageOpen = false;
  // The mark tells tests, and whoever changes this later, that text is allowed in here.
  const element = h("section", { class: "bc-parent", "data-parent": true });

  const speeds = speedsPage(() => icons);

  const button = (label: string, onTap: () => void, props: Record<string, string> = {}) => {
    const created = h("button", { type: "button", class: "bc-button", ...props }, label);
    created.addEventListener("click", onTap);
    return created;
  };
  const header = (title: string, back: HTMLElement) => h("header", {}, h("h1", {}, title), back);
  /** Replaces the content, but leaves the focus on the control that was used. */
  const fill = (...content: HTMLElement[]) => {
    const focused = document.activeElement;
    const key = focused instanceof HTMLElement && element.contains(focused) && focused.dataset.key;
    element.replaceChildren(...content);
    const again = key ? element.querySelector<HTMLElement>(`[data-key="${key}"]`) : null;
    (again ?? element.querySelector("button"))?.focus({ preventScroll: true });
  };

  function levelButton(level: Level): HTMLElement {
    const texts = TEXTS[preferences.lang];
    const { name, age } = texts.levels[level];
    const exists = LEVELS[level] !== undefined;
    const created = h(
      "button",
      {
        type: "button",
        class: "bc-level",
        "data-level": String(level),
        "data-key": `level-${level}`,
        "aria-pressed": String(shownLevel(preferences.level, maxLevel(runtime)) === level),
        disabled: !exists,
      },
      image({ picture: icons.get(`level-${level}`) }),
      h("strong", {}, `${level} · ${name}`),
      h("span", {}, exists ? age : texts.notYet),
    );
    if (!exists) created.append(image({ picture: icons.get("lock") }));
    created.addEventListener("click", () => preferences.set({ level }));
    return created;
  }

  function overview(): void {
    pageOpen = false;
    const { lang } = preferences;
    const texts = TEXTS[lang];
    const option = <T extends string>(key: string, label: string, on: boolean, tap: () => void) =>
      button(label, tap, { "data-key": key as T, "aria-pressed": String(on) });
    const section = (title: string, ...content: HTMLElement[]) =>
      h("section", {}, h("h2", {}, title), ...content);
    const options = (...content: HTMLElement[]) => h("div", { class: "bc-options" }, ...content);

    const levels = ([0, 1, 2, 3] as const).filter((level) => level <= maxLevel(runtime));
    const spoken = options(
      option("speech-on", texts.speechOn, preferences.speech, () =>
        preferences.set({ speech: true }),
      ),
      option("speech-off", texts.speechOff, !preferences.speech, () =>
        preferences.set({ speech: false }),
      ),
    );
    const { status, reason, manifest } = runtime;
    const content = [
      section(texts.level, options(...levels.map(levelButton))),
      ...(motorsOf(manifest).length > 0
        ? [
            section(
              texts.speeds,
              options(
                button(texts.speedsOpen, () => openPage(speeds), { "data-key": "page-speeds" }),
              ),
            ),
          ]
        : []),
      section(
        texts.language,
        options(
          ...(Object.keys(LANGUAGES) as Lang[]).map((it) =>
            option(`lang-${it}`, LANGUAGES[it], it === lang, () => preferences.set({ lang: it })),
          ),
        ),
      ),
      section(texts.speech, spoken, ...(speech.hasVoice(lang) ? [] : [h("p", {}, texts.noVoice)])),
      section(
        texts.device,
        h("p", {}, [manifest?.project.name, texts.status[status]].filter(Boolean).join(": ")),
        ...(reason ? [h("p", {}, h("code", {}, reason))] : []),
      ),
    ];
    if (pages.length > 0) {
      const entries = pages.map((page) =>
        button(page.title[lang], () => openPage(page), { "data-key": `page-${page.id}` }),
      );
      content.push(section(texts.more, options(...entries)));
    }
    fill(header(texts.title, button(texts.close, close, { "data-key": "close" })), ...content);
  }

  function openPage(page: ParentPage): void {
    const { lang } = preferences;
    const container = h("div", { class: "bc-page" });
    const back = button(TEXTS[lang].back, () => {
      leave();
      overview();
    });
    pageOpen = true;
    fill(header(page.title[lang], back), container);
    leavePage = page.open(container, { runtime, lang });
  }

  function leave(): void {
    leavePage?.();
    leavePage = undefined;
  }

  overview();
  return {
    element,
    update(current) {
      icons = current;
      if (!pageOpen) overview();
    },
    destroy: leave,
  };
}

/** Before a manifest arrived nothing limits the choice. */
export function maxLevel(runtime: Runtime): Level {
  return (runtime.manifest?.maxLevel ?? 3) as Level;
}

/** The highest existing level up to the chosen one and the limit of the device. */
export function shownLevel(chosen: Level, max: Level): Level {
  for (const level of [3, 2, 1] as const) {
    if (level <= chosen && level <= max && LEVELS[level]) return level;
  }
  return 0;
}
