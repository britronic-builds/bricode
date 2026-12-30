import {
  offered,
  SPEED_SYMBOLS,
  speedsOf,
  type Device,
  type Manifest,
  type SpeedSymbol,
} from "../core";
import type { Runtime } from "../runtime";
import { h } from "../ui/dom";
import { image, type Icons, type Lang } from "../ui/icons";
import type { ParentPage } from "./parent";
import { TEXTS } from "./texts";

/** The percent values of the speed symbols of one motor. */
type Speeds = Partial<Record<SpeedSymbol, number>>;

/** Percent by which one tap changes a speed. */
const STEP = 5;

/** Devices whose speeds can be set. */
export function motorsOf(manifest: Manifest | undefined): Device[] {
  return (manifest?.devices ?? []).filter(({ caps }) => caps.motor !== undefined);
}

/** The next value in this direction, or undefined if there is no room before the neighbours. */
export function nextSpeed(
  speeds: Speeds,
  symbol: SpeedSymbol,
  direction: 1 | -1,
  max: number,
): number | undefined {
  const symbols = offered(SPEED_SYMBOLS, speeds);
  const index = symbols.indexOf(symbol);
  const value = speeds[symbol] ?? 0;
  const valueOf = (at: number) => speeds[symbols[at] as SpeedSymbol];
  const low = (valueOf(index - 1) ?? 0) + STEP;
  const high = index + 1 < symbols.length ? (valueOf(index + 1) ?? max) - STEP : max;
  const next =
    direction > 0 ? (Math.floor(value / STEP) + 1) * STEP : (Math.ceil(value / STEP) - 1) * STEP;
  // Only the side it moves to counts: that is how values that are too close get apart.
  return (direction > 0 ? next <= high : next >= low) ? next : undefined;
}

/** What slow, medium and fast mean for each motor. The device stores it for all tablets. */
export function speedsPage(currentIcons: () => Icons): ParentPage {
  return {
    id: "speeds",
    title: { de: TEXTS.de.speeds, en: TEXTS.en.speeds },
    open: (container, { runtime, lang }) => openSpeeds(container, runtime, lang, currentIcons()),
  };
}

/** Builds the page: one row per motor and symbol with buttons for slower and faster. */
function openSpeeds(
  container: HTMLElement,
  runtime: Runtime,
  lang: Lang,
  icons: Icons,
): () => void {
  const texts = TEXTS[lang];
  /** Chosen here, but not yet part of the manifest. */
  const drafts = new Map<string, Speeds>();
  /** Roles whose draft has to be sent. */
  const unsent = new Set<string>();
  let sending = false;
  /** The row that is being tried out. */
  let tried: { role: string; symbol: SpeedSymbol } | undefined;
  let updates: (() => void)[] = [];
  let built = "";

  const list = h("div", {});
  const problem = h("p", { role: "status" });
  container.append(h("p", {}, texts.speedsHint), problem, list);

  const maxOf = ({ caps }: Device) => caps.motor?.max ?? 100;
  function speedsNow(device: Device): Speeds {
    const draft = drafts.get(device.role);
    if (draft) return draft;
    // Above the limit of the motor a value has no effect, so it is not shown either.
    const entries = Object.entries(speedsOf(device.caps.motor ?? {}));
    return Object.fromEntries(entries.map(([key, value]) => [key, Math.min(value, maxOf(device))]));
  }
  const deviceOf = (role: string) => motorsOf(runtime.manifest).find((it) => it.role === role);

  function drive(role: string, speed: number): void {
    problem.textContent = "";
    runtime
      .perform({ op: "motor.run", dev: role, speed })
      .catch(() => (problem.textContent = texts.noAnswer));
  }

  async function save(): Promise<void> {
    if (sending) return;
    sending = true;
    // One after the other, and only the latest: devices have little room for waiting messages.
    for (const role of unsent) {
      unsent.delete(role);
      const speeds = drafts.get(role);
      if (!speeds) continue;
      try {
        await runtime.request({ t: "settings.set", settings: { devices: { [role]: { speeds } } } });
      } catch {
        unsent.delete(role);
        drafts.delete(role);
        problem.textContent = texts.notSaved;
        update();
      }
    }
    sending = false;
  }

  function change(role: string, symbol: SpeedSymbol, direction: 1 | -1): void {
    const device = deviceOf(role);
    if (!device) return;
    const speeds = speedsNow(device);
    const next = nextSpeed(speeds, symbol, direction, maxOf(device));
    if (next === undefined) return;
    problem.textContent = "";
    drafts.set(role, { ...speeds, [symbol]: next });
    unsent.add(role);
    update();
    void save();
    // Whoever tries a speed out feels the change right away.
    const running = runtime.values(role).motor;
    if (tried?.role === role && tried.symbol === symbol && running) drive(role, next);
  }

  function createRow({ role, name }: Device, symbol: SpeedSymbol): HTMLElement {
    const { text } = icons.get(`speed-${symbol}`);
    const value = h("output", {});
    const button = (label: string, says: string, onTap: () => void) => {
      const created = h(
        "button",
        {
          type: "button",
          class: "bc-button",
          "aria-label": `${name ?? role}, ${text}: ${says}`,
        },
        label,
      );
      created.addEventListener("click", onTap);
      return created;
    };
    const less = button("−", texts.slower, () => change(role, symbol, -1));
    const more = button("+", texts.faster, () => change(role, symbol, 1));
    const attempt = button(texts.tryOut, texts.tryOut, () => {
      const device = deviceOf(role);
      if (!device) return;
      tried = { role, symbol };
      drive(role, speedsNow(device)[symbol] ?? 0);
    });
    updates.push(() => {
      const device = deviceOf(role);
      if (!device) return;
      const speeds = speedsNow(device);
      value.textContent = `${speeds[symbol]} %`;
      less.disabled = nextSpeed(speeds, symbol, -1, maxOf(device)) === undefined;
      more.disabled = nextSpeed(speeds, symbol, 1, maxOf(device)) === undefined;
    });
    return h(
      "div",
      { class: "bc-speed", "data-symbol": symbol },
      image({ picture: icons.get(`speed-${symbol}`) }),
      h("span", {}, text),
      less,
      value,
      more,
      attempt,
    );
  }

  /** Changes only what is different: a button must not vanish while a finger is on it. */
  function update(): void {
    const devices = motorsOf(runtime.manifest);
    const symbolsOf = ({ caps }: Device) => offered(SPEED_SYMBOLS, speedsOf(caps.motor ?? {}));
    const key = JSON.stringify(devices.map((it) => [it.role, it.name, symbolsOf(it)]));
    if (key !== built) {
      built = key;
      updates = [];
      list.replaceChildren(
        ...devices.map((device) =>
          h(
            "section",
            { "data-role": device.role },
            h("h2", {}, device.name ?? device.role),
            ...symbolsOf(device).map((symbol) => createRow(device, symbol)),
          ),
        ),
      );
    }
    for (const it of updates) it();
  }

  const ends = [
    runtime.on("manifest", () => {
      // The device knows best, unless something newer is on its way.
      if (!sending) drafts.clear();
      update();
    }),
    runtime.on("stop", () => (tried = undefined)),
  ];
  update();
  return () => {
    for (const end of ends) end();
    if (tried && runtime.values(tried.role).motor) {
      runtime.perform({ op: "motor.stop", dev: tried.role }).catch(() => undefined);
    }
  };
}
