import { checkManifest, Problem } from "../core";
import type {
  CustomMessage,
  ErrorCode,
  FromDevice,
  FromEditor,
  Hello,
  ImmediateAction,
  Location,
  Manifest,
  Programs,
  Run,
  Settings,
  State,
} from "../core";
import * as validators from "../core/generated/validators";

/** Major version of the runtime API this editor speaks. */
export const API_VERSION = 1;

/**
 * - `connecting`: not connected yet, or the connection was lost
 * - `ready`: hello and manifest have arrived
 * - `incompatible`: the device speaks another version or sent an unusable manifest; an adult
 *   has to help. `Runtime.reason` says why.
 */
export type Status = "connecting" | "ready" | "incompatible";

/** Values of one device by the keys of the `state` message. */
export type Values = Readonly<Record<string, State["value"]>>;

export interface RuntimeEvents {
  status: Status;
  manifest: Manifest;
  /** One value; comes for every message, also if the value is the same as before. */
  state: State;
  run: Run;
  programs: Programs["programs"];
  settings: Settings;
  /** `Runtime.stop` was called here, on this tablet. */
  stop: undefined;
  /** Message of the embedding project (`x.…`). */
  custom: CustomMessage & Record<string, unknown>;
}

/** A request the device answered with `error`, or did not answer (`no-answer`). */
export class RequestError extends Error {
  constructor(
    readonly code: ErrorCode | "no-answer",
    message: string,
    readonly at?: Location,
  ) {
    super(message);
    this.name = "RequestError";
  }
}

// Omit does not keep a union apart.
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
export type Request = WithoutId<FromEditor> | (WithoutId<CustomMessage> & Record<string, unknown>);

/**
 * What the editor knows of a device. Everything above the transport uses only this: levels,
 * parent area, simulator.
 */
export interface Runtime {
  readonly status: Status;
  /** For adults: why the status is `incompatible`. */
  readonly reason: string | undefined;
  readonly hello: Hello | undefined;
  readonly manifest: Manifest | undefined;
  readonly run: Run;
  readonly programs: Programs["programs"];
  readonly settings: Settings | undefined;
  values(role: string): Values;
  isOnline(role: string): boolean;

  connect(): void;
  close(): void;
  /** Calls `listener` for every event of this type; returns a function that ends it. */
  on<K extends keyof RuntimeEvents>(
    type: K,
    listener: (event: RuntimeEvents[K]) => void,
  ): () => void;

  /** Executes an action now. Rejects with a RequestError if it did not work. */
  perform(action: ImmediateAction): Promise<void>;
  /** Stops everything. Never fails; sent again after connecting until the device confirms it. */
  stop(): void;
  /** Sends a request and waits for its answer. Rejects with a RequestError. */
  request(message: Request): Promise<FromDevice>;
}

interface Pending {
  resolve(answer: FromDevice): void;
  reject(error: RequestError): void;
  timer: ReturnType<typeof setTimeout>;
}

const STOPPED: Run = { t: "run", state: "stopped", rules: [], failed: [] };

/**
 * Everything the transports have in common: request ids, answers, and the last known state.
 * A transport implements `connect`, `close` and `transmit`, and calls `opened`, `lost` and
 * `receive`.
 */
export abstract class BaseRuntime implements Runtime {
  status: Status = "connecting";
  reason: string | undefined;
  hello: Hello | undefined;
  manifest: Manifest | undefined;
  run: Run = STOPPED;
  programs: Programs["programs"] = [];
  settings: Settings | undefined;

  private readonly deviceValues = new Map<string, Record<string, State["value"]>>();
  private readonly listeners = new Map<string, Set<(event: never) => void>>();
  private readonly pending = new Map<number, Pending>();
  private nextId = 1;
  private open = false;
  /** The current connection began with a hello this editor understands. */
  private greeted = false;
  /** A stop the device has not confirmed yet. */
  private stopWanted = false;
  private stops = 0;

  /** `timeout`: milliseconds until a request counts as not answered. */
  constructor(protected readonly timeout = 5000) {}

  abstract connect(): void;
  abstract close(): void;
  protected abstract transmit(message: FromEditor | CustomMessage): void;

  values(role: string): Values {
    return this.deviceValues.get(role) ?? {};
  }

  isOnline(role: string): boolean {
    const reported = this.values(role).online;
    if (typeof reported === "boolean") return reported;
    return this.manifest?.devices.find((device) => device.role === role)?.online ?? true;
  }

  on<K extends keyof RuntimeEvents>(
    type: K,
    listener: (event: RuntimeEvents[K]) => void,
  ): () => void {
    const listeners = this.listeners.get(type) ?? new Set();
    this.listeners.set(type, listeners);
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  async perform(action: ImmediateAction): Promise<void> {
    await this.request({ t: "do", ...action });
  }

  stop(): void {
    this.stopWanted = true;
    this.stops++;
    // Before the listeners: whatever they do must not delay it.
    if (this.open) this.sendStop();
    this.emit("stop", undefined);
  }

  /** A stop counts only when the device has answered; until then every connection repeats it. */
  private sendStop(): void {
    const { stops } = this;
    const answered = () => {
      if (stops === this.stops) this.stopWanted = false;
    };
    this.request({ t: "stop" }).then(answered, (error: RequestError) => {
      if (error.code !== "no-answer") answered();
    });
  }

  request(message: Request): Promise<FromDevice> {
    return new Promise((resolve, reject) => {
      if (!this.open) {
        reject(new RequestError("no-answer", "not connected"));
        return;
      }
      const id = this.nextId++;
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new RequestError("no-answer", `no answer to ${message.t}`));
        this.unanswered();
      }, this.timeout);
      this.pending.set(id, { resolve, reject, timer });
      this.transmit({ ...message, id } as FromEditor);
    });
  }

  /** Transport: the connection is up. */
  protected opened(): void {
    this.open = true;
    this.greeted = false;
    if (this.stopWanted) this.sendStop();
  }

  /** Transport: the connection is gone. The last manifest stays, so the picture does too. */
  protected lost(): void {
    this.open = false;
    this.greeted = false;
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(new RequestError("no-answer", "connection lost"));
    }
    this.pending.clear();
    this.setStatus("connecting");
  }

  /** The device owes an answer. A transport can use this to notice a dead connection. */
  protected unanswered(): void {}

  /** Transport: a message arrived. Unknown and malformed messages are ignored. */
  protected receive(message: unknown): void {
    if (typeof message !== "object" || message === null) return;
    const { t, id } = message as { t?: unknown; id?: unknown };
    if (typeof t !== "string") return;
    if (t.startsWith("x.")) this.emit("custom", message as RuntimeEvents["custom"]);
    else if (t === "manifest") this.receiveManifest((message as { manifest?: unknown }).manifest);
    else if (t === "program") {
      // The one who asked checks the program: only that place can do something about it.
    } else if (t in validators) {
      const valid = validators[t as keyof typeof validators];
      // An answer must not get lost because of its content.
      if (valid(message)) this.receiveKnown(message as FromDevice);
      else if (t === "hello") {
        this.greeted = false;
        this.hello = undefined;
        this.fail("the device sent an unusable hello");
      } else if (t !== "ok" && t !== "error") return;
    } else return;
    if (typeof id === "number") this.answer(id, message as FromDevice);
  }

  private receiveKnown(message: FromDevice): void {
    switch (message.t) {
      case "hello":
        this.hello = message;
        this.deviceValues.clear();
        this.manifest = undefined;
        this.run = STOPPED;
        this.greeted = message.v === API_VERSION;
        if (this.greeted) this.setStatus("connecting");
        else this.fail(`the device speaks version ${message.v}, this editor ${API_VERSION}`);
        break;
      case "state": {
        const values = this.deviceValues.get(message.dev) ?? {};
        this.deviceValues.set(message.dev, { ...values, [message.key]: message.value });
        this.emit("state", message);
        break;
      }
      case "run":
        this.run = message;
        this.emit("run", message);
        break;
      case "programs":
        this.programs = message.programs;
        this.emit("programs", message.programs);
        break;
      case "settings":
        this.settings = message.settings;
        this.emit("settings", message.settings);
        break;
      default:
    }
  }

  private receiveManifest(data: unknown): void {
    if (!this.greeted) return;
    try {
      this.manifest = checkManifest(data);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      this.fail(`unusable manifest: ${error.message} (${error.code})`);
      return;
    }
    const roles = new Set(this.manifest.devices.map(({ role }) => role));
    for (const [role, values] of this.deviceValues) {
      if (!roles.has(role)) this.deviceValues.delete(role);
      // The manifest is newer than what was reported before.
      else delete values.online;
    }
    this.emit("manifest", this.manifest);
    this.setStatus("ready");
  }

  private answer(id: number, message: FromDevice): void {
    const pending = this.pending.get(id);
    if (!pending) return;
    this.pending.delete(id);
    clearTimeout(pending.timer);
    if (message.t === "error") {
      pending.reject(new RequestError(message.code, message.msg, message.at));
    } else pending.resolve(message);
  }

  private fail(reason: string): void {
    this.reason = reason;
    this.setStatus("incompatible");
  }

  private setStatus(status: Status): void {
    if (status !== "incompatible") this.reason = undefined;
    if (status === this.status) return;
    this.status = status;
    this.emit("status", status);
  }

  private emit<K extends keyof RuntimeEvents>(type: K, event: RuntimeEvents[K]): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
      (listener as (event: RuntimeEvents[K]) => void)(event);
    }
  }
}
