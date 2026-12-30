import { checkAction, checkProgram, levelsOf, Problem, speedsOf } from "../core";
import type {
  CustomMessage,
  Device,
  FromDevice,
  FromEditor,
  ImmediateAction,
  Manifest,
  Program,
  Programs,
  Settings,
  State,
} from "../core";
import { BaseRuntime } from "./runtime";

/** A session as in spec/examples/api/. */
export interface Recording {
  messages: { from: "device" | "editor"; message: FromDevice | FromEditor | CustomMessage }[];
}

const NOT_FOUND: WithoutId<FromDevice> = {
  t: "error",
  code: "not-found",
  msg: "no such program",
};

/**
 * A device without a device: confirms actions and reports the resulting values. It checks a
 * program, stores it and says that it runs, but does not execute it; that is the job of the
 * simulator with the real engine.
 */
export class FakeRuntime extends BaseRuntime {
  /** Everything the editor sent, oldest first. */
  readonly sent: (FromEditor | CustomMessage)[] = [];
  /** The stored programs by their ID. */
  readonly storage = new Map<string, Program>();
  private stored: Settings;
  private connected = false;

  constructor(
    private device: Manifest,
    settings: Settings = {},
  ) {
    super();
    this.stored = settings;
  }

  connect(): void {
    this.connected = true;
    later(() => {
      if (!this.connected) return;
      this.opened();
      this.emulate({
        t: "hello",
        v: 1,
        engine: "0.0.0-fake",
        limits: { bytes: 16384, rules: 16, steps: 256, depth: 8, variables: 32 },
      });
      this.emulate({ t: "manifest", manifest: this.device });
      this.emulate(this.list());
      this.emulate({ t: "run", state: "stopped", rules: [], failed: [] });
    });
  }

  close(): void {
    this.connected = false;
    this.lost();
  }

  /** Pretends that the device sent this, for example a sensor value. */
  emulate(message: FromDevice | CustomMessage): void {
    if (message.t === "manifest") this.device = (message as { manifest: Manifest }).manifest;
    // A copy, as after a trip through the network.
    this.receive(structuredClone(message));
  }

  protected transmit(message: FromEditor | CustomMessage): void {
    this.sent.push(structuredClone(message));
    later(() => {
      if (!this.connected) return;
      const { id } = message;
      const answer = this.handle(message as FromEditor);
      if (id !== undefined) this.emulate({ ...answer, id } as FromDevice);
    });
  }

  /** The answer of the pretended device to a message of the editor. */
  private handle(message: FromEditor): WithoutId<FromDevice> {
    switch (message.t) {
      case "do":
        return this.execute(message);
      case "stop":
      case "program.stop":
        this.makeSafe();
        return { t: "ok" };
      case "program.run": {
        const { program } = message;
        const data = message.data ?? this.storage.get(program ?? "");
        if (!data) return NOT_FOUND;
        const refused = this.refuse(data);
        if (refused) return refused;
        const id = program !== undefined && { program };
        later(() => this.emulate({ t: "run", state: "running", ...id, rules: [], failed: [] }));
        return { t: "ok" };
      }
      case "program.list":
        return this.list();
      case "program.put": {
        const refused = this.refuse(message.data);
        if (refused) return refused;
        const program = message.program ?? `new${this.storage.size + 1}`;
        this.storage.set(program, message.data);
        later(() => this.emulate(this.list()));
        return { t: "ok", program };
      }
      case "program.get": {
        const data = this.storage.get(message.program);
        return data ? { t: "program", program: message.program, data } : NOT_FOUND;
      }
      case "program.delete":
        if (!this.storage.delete(message.program)) return NOT_FOUND;
        later(() => this.emulate(this.list()));
        return { t: "ok" };
      case "settings.get":
        return { t: "settings", settings: this.stored };
      case "settings.set": {
        const { level, lang, devices = {}, ...others } = message.settings;
        const known = Object.entries(devices).every(
          ([role, values = {}]) =>
            this.device.devices.some((it) => it.role === role && it.caps.motor) &&
            Object.keys(values).every((key) => key === "speeds"),
        );
        if (Object.keys(others).length > 0 || !known) break;
        this.stored = {
          ...this.stored,
          ...(level !== undefined && { level }),
          ...(lang !== undefined && { lang }),
        };
        const manifest = structuredClone(this.device);
        for (const { role, caps } of manifest.devices) {
          const speeds = devices[role]?.speeds;
          if (caps.motor && speeds) caps.motor.speeds = { ...speedsOf(caps.motor), ...speeds };
        }
        later(() => {
          this.emulate({ t: "settings", settings: this.stored });
          if (Object.keys(devices).length > 0) this.emulate({ t: "manifest", manifest });
        });
        return { t: "ok" };
      }
      default:
    }
    return { t: "error", code: "bad-message", msg: `the fake device does not know ${message.t}` };
  }

  /** The list of stored programs, as the device reports it. */
  private list(): Programs {
    return { t: "programs", programs: [...this.storage.keys()].map((program) => ({ program })) };
  }

  /** The error for a program this device cannot take; undefined if it is fine. */
  private refuse(program: Program): WithoutId<FromDevice> | undefined {
    try {
      checkProgram(program, this.device);
      return undefined;
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      return { t: "error", code: error.code, msg: error.message, at: error.at };
    }
  }

  /** Checks an immediate action and reports the value it leads to. */
  private execute(message: ImmediateAction): WithoutId<FromDevice> {
    try {
      checkAction(message, this.device);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      return { t: "error", code: error.code, msg: error.message, at: error.at };
    }
    if (message.op === "stop.all") {
      this.makeSafe();
      return { t: "ok" };
    }
    const device = this.find(message);
    if (!device || !this.isOnline(device.role)) {
      return { t: "error", code: "failed", msg: `${device?.role ?? "device"} did not answer` };
    }
    const result = resultOf(message, device);
    if (result) this.report(device, ...result);
    return { t: "ok" };
  }

  /** The device an action is meant for; `checkAction` made sure that there is exactly one. */
  private find(action: Exclude<ImmediateAction, { op: "stop.all" }>): Device | undefined {
    const { devices } = this.device;
    if (action.dev !== undefined) return devices.find(({ role }) => role === action.dev);
    if (action.op === "act") {
      return devices.find(({ caps }) => caps.custom?.actions?.some((a) => a.name === action.name));
    }
    const cap = action.op.split(".")[0] as "motor" | "light" | "rgb" | "sound" | "position";
    return devices.find(({ caps }) => caps[cap]);
  }

  /** What a stop does: every motor stands. */
  private makeSafe(): void {
    for (const device of this.device.devices) {
      const { motor, position } = device.caps;
      if (motor) this.report(device, "motor", 0);
      const safe = position?.safe && position.positions[position.safe];
      if (typeof safe === "number") this.report(device, "position", safe);
    }
    this.emulate({ t: "run", state: "stopped", rules: [], failed: [] });
  }

  /** Sends a `state` message for one value of a device. */
  private report({ role }: Device, key: string, value: State["value"]): void {
    this.emulate({ t: "state", dev: role, key, value });
  }
}

/** The value a device reports after an action, with symbols resolved as the engine does. */
function resultOf(action: ImmediateAction, { caps }: Device): [string, State["value"]] | undefined {
  switch (action.op) {
    case "motor.run": {
      const { speeds, max = 100 } = caps.motor ?? {};
      const { speed, dir } = action;
      const percent = typeof speed === "number" ? speed : (speedsOf({ speeds })[speed] ?? 0);
      const limited = Math.min(max, Math.max(-max, percent));
      return ["motor", dir === "rev" ? 0 - limited : limited];
    }
    case "motor.stop":
      return ["motor", 0];
    case "light.set": {
      const { level } = action;
      return [
        "light",
        typeof level === "number" ? level : (levelsOf(caps.light ?? {})[level] ?? 0),
      ];
    }
    case "rgb.set":
      return ["rgb", action.color];
    case "position.set": {
      const { pos } = action;
      return ["position", typeof pos === "number" ? pos : (caps.position?.positions[pos] ?? 0)];
    }
    default:
      return undefined;
  }
}

/**
 * Plays a recorded session: sends what the device sent, up to the next message of the editor,
 * and goes on when the editor sends exactly this message. Request ids may differ.
 */
export class RecordedRuntime extends BaseRuntime {
  /** What the editor sent although the recording says something else. */
  readonly unexpected: (FromEditor | CustomMessage)[] = [];
  private next = 0;
  /** Recorded id -> id the editor used now. */
  private readonly ids = new Map<number, number>();

  constructor(private readonly recording: Recording) {
    super();
  }

  get finished(): boolean {
    return this.next >= this.recording.messages.length;
  }

  connect(): void {
    later(() => {
      this.opened();
      this.play();
    });
  }

  close(): void {
    this.lost();
  }

  protected transmit(message: FromEditor | CustomMessage): void {
    const expected = this.recording.messages[this.next];
    if (expected?.from !== "editor" || !sameMessage(expected.message, message)) {
      this.unexpected.push(message);
      return;
    }
    this.next++;
    const { id } = message;
    const recorded = expected.message.id;
    if (id !== undefined && recorded !== undefined) this.ids.set(recorded, id);
    later(() => {
      // The recorded editor did not want an answer, this one does.
      if (id !== undefined && recorded === undefined) this.receive({ t: "ok", id });
      this.play();
    });
  }

  private play(): void {
    for (;;) {
      const item = this.recording.messages[this.next];
      if (item?.from !== "device") return;
      this.next++;
      const message = structuredClone(item.message);
      if (message.id !== undefined) message.id = this.ids.get(message.id) ?? message.id;
      this.receive(message);
    }
  }
}

type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;

/** Never answer while the editor is still sending: a real device cannot do that either. */
const later = (action: () => void) => setTimeout(action, 0);

/** Whether two messages are the same apart from their id and the order of their fields. */
function sameMessage(a: object, b: object): boolean {
  const plain = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(plain);
    if (typeof value !== "object" || value === null) return value;
    const entries = Object.entries(value).sort(([x], [y]) => (x < y ? -1 : 1));
    return entries.map(([key, item]) => [key, plain(item)]);
  };
  const text = (message: object) => JSON.stringify(plain({ ...message, id: 0 }));
  return text(a) === text(b);
}
