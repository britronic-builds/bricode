import type { Level } from "./core";
import type { Runtime } from "./runtime";
import type { Lang } from "./ui/icons";

/** Key in the storage of the browser. */
const KEY = "bricode";

/** What can be chosen in the parent area. */
export interface PreferenceValues {
  /** The chosen level; the device may allow less. */
  level: Level;
  lang: Lang;
  /** Reading aloud. Belongs to this tablet, so the device does not know it. */
  speech: boolean;
}

/**
 * What adults choose in the parent area. Level and language are settings of the device, so
 * that all tablets agree; the copy here serves devices that do not store settings.
 */
export class Preferences {
  private values: PreferenceValues;
  private readonly ends: (() => void)[];

  constructor(
    private readonly runtime: Runtime,
    private readonly changed: () => void,
  ) {
    this.values = {
      level: 0,
      lang: navigator.language.toLowerCase().startsWith("de") ? "de" : "en",
      speech: true,
      ...load(),
    };
    this.ends = [
      runtime.on("status", (status) => {
        if (status === "ready") runtime.request({ t: "settings.get" }).catch(() => undefined);
      }),
      runtime.on("settings", ({ level, lang }) => {
        this.apply({
          ...(level !== undefined && { level: level as Level }),
          ...(lang !== undefined && { lang }),
        });
      }),
    ];
  }

  get level(): Level {
    return this.values.level;
  }
  get lang(): Lang {
    return this.values.lang;
  }
  get speech(): boolean {
    return this.values.speech;
  }

  /** Changes preferences here and, for level and language, on the device. */
  set(change: Partial<PreferenceValues>): void {
    this.apply(change);
    const { level, lang } = change;
    if (level === undefined && lang === undefined) return;
    const settings = { ...(level !== undefined && { level }), ...(lang !== undefined && { lang }) };
    // A device without storage says no; then the copy on this tablet has to do.
    this.runtime.request({ t: "settings.set", settings }).catch(() => undefined);
  }

  destroy(): void {
    for (const end of this.ends) end();
  }

  /** Takes over new values, keeps them on this tablet and reports the change. */
  private apply(change: Partial<PreferenceValues>): void {
    const next = { ...this.values, ...change };
    if (JSON.stringify(next) === JSON.stringify(this.values)) return;
    this.values = next;
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Private mode or a full storage: the choice holds until the page is closed.
    }
    this.changed();
  }
}

/** Only what is really usable: the storage may come from another version. */
function load(): Partial<PreferenceValues> {
  try {
    const { level, lang, speech } = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      ...([0, 1, 2, 3].includes(level) && { level }),
      ...((lang === "de" || lang === "en") && { lang }),
      ...(typeof speech === "boolean" && { speech }),
    };
  } catch {
    return {};
  }
}
