import { capabilitiesOf, type Device } from "../../core";
import { h, replay } from "../../ui/dom";
import { onResize } from "../../ui/fit";
import { distinguish, image, type Numbered } from "../../ui/icons";
import type { LevelContext, LevelView } from "../level";
import { createTakeover, type Takeover } from "../takeover";
import { arrange } from "./arrange";
import { CONTROLS, type Control } from "./controls";

/** How long the picture stays that says: this did not work. */
const NOTICE_MS = 2000;

/** Level 0, trying things out: one card per device with a control per capability. */
export function createLevel0(context: LevelContext): LevelView {
  const { runtime, manifest, icons } = context;
  const pictures = distinguish(manifest.devices.map((device) => icons.device(device)));
  const takeover = createTakeover(runtime);
  const cards = new Map<string, Card>();
  manifest.devices.forEach((device, index) => {
    const card = createCard(context, takeover, device, pictures[index] as Numbered);
    if (card) cards.set(device.role, card);
  });
  const updateAll = () => {
    for (const card of cards.values()) card.update();
  };
  const ends = [
    // A manifest replaces older reports, also if it is the same as before.
    runtime.on("manifest", updateAll),
    runtime.on("stop", () => {
      for (const { controls } of cards.values()) for (const it of controls) it.halt?.();
    }),
    runtime.on("state", (state) => {
      const card = cards.get(state.dev);
      card?.update();
      if (takeover.active && state.key === "motor") return;
      for (const control of card?.controls ?? []) control.event?.(state);
    }),
  ];
  updateAll();
  const level = h("div", { class: "bc-level0" }, ...[...cards.values()].map((it) => it.element));
  const element = h("div", { class: "bc-space" }, level);
  ends.push(onResize(element, () => arrange(element, level, [...cards.values()])));
  return {
    element,
    destroy() {
      for (const end of ends) end();
      takeover.destroy();
      for (const card of cards.values()) card.destroy();
    },
  };
}

interface Card {
  element: HTMLElement;
  grid: HTMLElement;
  controls: Control[];
  update(): void;
  destroy(): void;
}

/** Undefined if there is nothing on the device that this level can show. */
function createCard(
  context: LevelContext,
  takeover: Takeover,
  device: Device,
  numbered: Numbered,
): Card | undefined {
  const { runtime, icons, say } = context;
  const { role } = device;
  // A remote control is in the hand of the child. Its picture would only take room from the tiles.
  if (capabilitiesOf(device).every((cap) => cap === "buttons")) return undefined;
  const { text: name } = numbered.picture;
  const offline = icons.get("offline");
  const notice = h("div", { class: "bc-notice", hidden: true }, image({ picture: offline }));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const showNotice = () => {
    clearTimeout(timer);
    notice.hidden = false;
    replay(notice, "bc-shake");
    timer = setTimeout(() => (notice.hidden = true), NOTICE_MS);
  };

  const controls = capabilitiesOf(device).flatMap((cap) => {
    const control = CONTROLS[cap]({
      device,
      name,
      icons,
      say,
      // A horn or a light goes along with a running program, a hand on the motor does not.
      perform: (action) => (cap === "motor" ? takeover : runtime).perform(action).catch(showNotice),
    });
    return control ? [control] : [];
  });
  if (controls.length === 0) return undefined;

  const grid = h("div", { class: "bc-controls" }, ...controls.map((control) => control.element));
  const element = h(
    "section",
    { class: "bc-card", "data-role": role, "aria-label": name },
    h("div", { class: "bc-device" }, image(numbered)),
    grid,
    notice,
  );
  // Before the tiles get it: nothing on a device that is away can be switched.
  const refuse = (event: Event) => {
    if (runtime.isOnline(role)) return;
    // Tiles act on a click, a slider as soon as it is touched.
    const onSlider = (event.target as Element).closest(".bc-slider") !== null;
    if (onSlider === (event.type === "click")) return;
    event.stopPropagation();
    say(offline.text);
    showNotice();
  };
  for (const type of ["click", "pointerdown", "input"]) {
    element.addEventListener(type, refuse, { capture: true });
  }
  return {
    element,
    grid,
    controls,
    update() {
      const online = runtime.isOnline(role);
      element.classList.toggle("bc-offline", !online);
      for (const control of controls) {
        if (!online) control.halt?.();
        control.update?.(runtime.values(role));
      }
    },
    destroy() {
      clearTimeout(timer);
      for (const control of controls) control.destroy?.();
    },
  };
}
