import type { Level } from "../core";
import type { Lang } from "../ui/icons";

interface Texts {
  title: string;
  unlock: string;
  close: string;
  back: string;
  level: string;
  levels: Record<Level, { name: string; age: string }>;
  notYet: string;
  language: string;
  speech: string;
  speechOn: string;
  speechOff: string;
  noVoice: string;
  device: string;
  status: Record<"connecting" | "ready" | "incompatible", string>;
  more: string;
  speeds: string;
  speedsOpen: string;
  speedsHint: string;
  slower: string;
  faster: string;
  tryOut: string;
  notSaved: string;
  noAnswer: string;
}

/** The only texts people have to read. */
export const TEXTS: Record<Lang, Texts> = {
  de: {
    title: "Für Eltern",
    unlock: "Elternbereich: beide Schlösser drei Sekunden halten",
    close: "Schließen",
    back: "Zurück",
    level: "Stufe",
    levels: {
      0: { name: "Ausprobieren", age: "ab etwa 3 Jahren" },
      1: { name: "Bilderkette", age: "ab etwa 5 Jahren" },
      2: { name: "Wenn-Dann", age: "ab etwa 6 Jahren" },
      3: { name: "Blöcke", age: "ab etwa 8 Jahren" },
    },
    notYet: "kommt später",
    language: "Sprache",
    speech: "Vorlesen beim Antippen",
    speechOn: "An",
    speechOff: "Aus",
    noVoice: "Auf diesem Gerät ist für die gewählte Sprache keine Stimme installiert.",
    device: "Gerät",
    status: {
      connecting: "Verbindung wird gesucht …",
      ready: "Verbunden",
      incompatible: "Gerät und Editor passen nicht zusammen. Bitte beide aktualisieren.",
    },
    more: "Weitere Einstellungen",
    speeds: "Geschwindigkeit",
    speedsOpen: "Langsam, mittel und schnell einstellen",
    speedsHint:
      "Testen fährt los, der rote Knopf hält an. Ist ein Wert zu klein, läuft der Motor nicht an.",
    slower: "langsamer",
    faster: "schneller",
    tryOut: "Testen",
    notSaved: "Das Gerät hat den Wert nicht gespeichert.",
    noAnswer: "Der Motor lässt sich gerade nicht starten.",
  },
  en: {
    title: "For parents",
    unlock: "Parent area: hold both locks for three seconds",
    close: "Close",
    back: "Back",
    level: "Level",
    levels: {
      0: { name: "Try out", age: "from about 3 years" },
      1: { name: "Picture chain", age: "from about 5 years" },
      2: { name: "If-then", age: "from about 6 years" },
      3: { name: "Blocks", age: "from about 8 years" },
    },
    notYet: "coming later",
    language: "Language",
    speech: "Read aloud when tapped",
    speechOn: "On",
    speechOff: "Off",
    noVoice: "This device has no installed voice for the chosen language.",
    device: "Device",
    status: {
      connecting: "Looking for the device …",
      ready: "Connected",
      incompatible: "Device and editor do not fit together. Please update both.",
    },
    more: "More settings",
    speeds: "Speed",
    speedsOpen: "Set slow, medium and fast",
    speedsHint:
      "Try starts the motor, the red button stops it. If a value is too small, the motor does not start.",
    slower: "slower",
    faster: "faster",
    tryOut: "Try",
    notSaved: "The device did not store the value.",
    noAnswer: "The motor cannot be started right now.",
  },
};
