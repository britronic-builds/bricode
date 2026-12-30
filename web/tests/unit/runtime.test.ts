import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { State } from "../../src/core";
import {
  FakeRuntime,
  RecordedRuntime,
  RequestError,
  WebSocketRuntime,
  type Recording,
  type Request,
  type Runtime,
} from "../../src/runtime";
import { manifestOf, readAll } from "./spec-files";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const settle = () => vi.advanceTimersByTimeAsync(10);
const codeOf = (promise: Promise<unknown>) =>
  promise.then(
    () => "ok",
    (error: RequestError) => error.code,
  );
const hello = {
  t: "hello",
  v: 1,
  engine: "0.1.0",
  limits: { bytes: 16384, rules: 16, steps: 256, depth: 8, variables: 32 },
};

async function fake(name: string): Promise<{ runtime: FakeRuntime; states: State[] }> {
  const runtime = new FakeRuntime(manifestOf(name));
  const states: State[] = [];
  runtime.on("state", (state) => states.push(state));
  runtime.connect();
  await settle();
  return { runtime, states };
}

describe("FakeRuntime", () => {
  test("connects and delivers the manifest", async () => {
    const { runtime } = await fake("train");
    expect(runtime.status).toBe("ready");
    expect(runtime.manifest).toEqual(manifestOf("train"));
  });

  test("confirms actions and reports resolved values", async () => {
    const { runtime, states } = await fake("arm");
    const done = Promise.all([
      runtime.perform({ op: "motor.run", dev: "belt1", speed: "slow" }),
      runtime.perform({ op: "motor.run", dev: "belt1", speed: 100 }),
      runtime.perform({ op: "position.set", dev: "base1", pos: "left" }),
    ]);
    await settle();
    await done;
    expect(states.map(({ dev, value }) => [dev, value])).toEqual([
      ["belt1", 20],
      ["belt1", 80],
      ["base1", -90],
    ]);
    expect(runtime.values("belt1")).toEqual({ motor: 80 });
  });

  test("finds the device if dev is missing", async () => {
    const { runtime, states } = await fake("train");
    void runtime.perform({ op: "motor.run", speed: "fast", dir: "rev" });
    await settle();
    expect(states).toEqual([{ t: "state", dev: "train1", key: "motor", value: -90 }]);
  });

  test("rejects what the manifest does not offer, and devices that are offline", async () => {
    const { runtime, states } = await fake("lights");
    const codes = Promise.all([
      codeOf(runtime.perform({ op: "light.set", dev: "lamp1", level: "dim" })),
      codeOf(runtime.perform({ op: "sound.play", sound: "chime" })),
    ]);
    await settle();
    expect(await codes).toEqual(["unknown-value", "failed"]);
    expect(states).toEqual([]);
  });

  test("stop puts every actuator into its safe state", async () => {
    const { runtime, states } = await fake("train");
    runtime.stop();
    await settle();
    expect(runtime.sent).toEqual([{ t: "stop", id: 1 }]);
    expect(states.map(({ dev, value }) => [dev, value])).toEqual([
      ["train1", 0],
      ["gate1", 90],
    ]);
  });

  test("keeps level and language", async () => {
    const { runtime } = await fake("train");
    void runtime.request({ t: "settings.set", settings: { level: 1, lang: "de" } });
    void runtime.request({ t: "settings.set", settings: { lang: "en" } });
    await settle();
    expect(runtime.settings).toEqual({ level: 1, lang: "en" });
  });

  test("a new manifest wins over older reports", async () => {
    const { runtime } = await fake("train");
    runtime.emulate({ t: "state", dev: "train1", key: "online", value: false });
    runtime.emulate({ t: "state", dev: "train1", key: "motor", value: 30 });
    expect(runtime.isOnline("train1")).toBe(false);
    runtime.emulate({ t: "manifest", manifest: manifestOf("train") });
    expect(runtime.isOnline("train1")).toBe(true);
    expect(runtime.values("train1")).toEqual({ motor: 30 });
    runtime.emulate({ t: "manifest", manifest: manifestOf("arm") });
    expect(runtime.values("train1")).toEqual({});
  });
});

describe("messages from the device", () => {
  test("another major version needs an adult", async () => {
    const { runtime } = await fake("train");
    runtime.emulate({ ...hello, t: "hello", v: 2 });
    runtime.emulate({ t: "manifest", manifest: manifestOf("train") });
    expect(runtime.status).toBe("incompatible");
    expect(runtime.reason).toContain("version 2");
  });

  test("an unusable manifest needs an adult, until a good one arrives", async () => {
    const { runtime } = await fake("train");
    const twice = manifestOf("train");
    twice.devices = [...twice.devices, ...twice.devices];
    runtime.emulate({ t: "manifest", manifest: twice });
    expect(runtime.status).toBe("incompatible");
    expect(runtime.reason).toContain("duplicate-name");
    runtime.emulate({ t: "manifest", manifest: manifestOf("train") });
    expect(runtime.status).toBe("ready");
    expect(runtime.reason).toBeUndefined();
  });

  test("malformed and unknown messages are ignored, custom ones passed on", async () => {
    const { runtime, states } = await fake("train");
    const custom = vi.fn();
    runtime.on("custom", custom);
    runtime.emulate({ t: "state", dev: "train1", key: "motor" } as never);
    runtime.emulate({ t: "something" });
    runtime.emulate("nonsense" as never);
    runtime.emulate({ t: "x.toy-railway.paired" });
    expect(states).toEqual([]);
    expect(custom).toHaveBeenCalledExactlyOnceWith({ t: "x.toy-railway.paired" });
  });
});

describe("RecordedRuntime", () => {
  test.each(readAll<Recording>("examples", "api"))("plays $file", async ({ data }) => {
    const runtime = new RecordedRuntime(data);
    runtime.connect();
    await settle();
    const answers: string[] = [];
    for (const { from, message } of data.messages) {
      if (from !== "editor") continue;
      if (message.t === "stop") runtime.stop();
      else {
        const request = { ...message };
        delete request.id;
        void codeOf(runtime.request(request as Request)).then((code) => answers.push(code));
      }
      await settle();
    }
    expect(runtime.unexpected).toEqual([]);
    expect(runtime.finished).toBe(true);
    expect(answers.filter((code) => code !== "ok")).toEqual(["failed", "not-found"]);
    expect(runtime.values("train1")).toEqual({ motor: 0 });
    expect(runtime.settings?.lang).toBe("de");
  });

  test("notices when the editor does something else", async () => {
    const [session] = readAll<Recording>("examples", "api");
    const runtime = new RecordedRuntime(session?.data ?? { messages: [] });
    runtime.connect();
    await settle();
    runtime.stop();
    expect(runtime.unexpected).toEqual([{ t: "stop", id: 1 }]);
  });
});

class FakeSocket {
  static all: FakeSocket[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  sent: Record<string, unknown>[] = [];
  closed = false;
  constructor(readonly url: string) {
    FakeSocket.all.push(this);
  }
  send(text: string) {
    this.sent.push(JSON.parse(text));
  }
  close() {
    this.closed = true;
  }
  deliver(message: unknown) {
    this.onmessage?.({ data: typeof message === "string" ? message : JSON.stringify(message) });
  }
}

describe("WebSocketRuntime", () => {
  beforeEach(() => {
    FakeSocket.all = [];
    vi.stubGlobal("WebSocket", FakeSocket);
  });
  const open = (runtime: Runtime) => {
    runtime.connect();
    return reopen();
  };
  const reopen = () => {
    const socket = FakeSocket.all.at(-1) as FakeSocket;
    socket.onopen?.();
    socket.deliver(hello);
    socket.deliver({ t: "manifest", manifest: manifestOf("train") });
    return socket;
  };

  test("sends requests with ids and matches the answers", async () => {
    const runtime = new WebSocketRuntime("ws://device/ws");
    const socket = open(runtime);
    expect(runtime.status).toBe("ready");
    const first = codeOf(runtime.perform({ op: "motor.stop", dev: "train1" }));
    const second = codeOf(runtime.perform({ op: "motor.run", dev: "train1", speed: "slow" }));
    expect(socket.sent).toEqual([
      { t: "do", id: 1, op: "motor.stop", dev: "train1" },
      { t: "do", id: 2, op: "motor.run", dev: "train1", speed: "slow" },
    ]);
    socket.deliver("not json");
    socket.deliver({ t: "error", id: 2, code: "busy", msg: "later" });
    socket.deliver({ t: "ok", id: 1 });
    expect(await Promise.all([first, second])).toEqual(["ok", "busy"]);
  });

  test("connects again, with growing pauses, and keeps the manifest meanwhile", async () => {
    const runtime = new WebSocketRuntime("ws://device/ws", { retry: { first: 100, most: 200 } });
    open(runtime);
    const waiting = codeOf(runtime.request({ t: "program.list" }));
    FakeSocket.all[0]?.onclose?.();
    expect(await waiting).toBe("no-answer");
    expect(runtime.status).toBe("connecting");
    expect(runtime.manifest).toBeDefined();
    for (const [pause, sockets] of [
      [100, 2],
      [200, 3],
      [200, 4],
    ] as const) {
      await vi.advanceTimersByTimeAsync(pause - 1);
      expect(FakeSocket.all).toHaveLength(sockets - 1);
      await vi.advanceTimersByTimeAsync(1);
      expect(FakeSocket.all).toHaveLength(sockets);
      if (sockets < 4) FakeSocket.all.at(-1)?.onclose?.();
    }
    reopen();
    expect(runtime.status).toBe("ready");
  });

  test("a stop without connection is sent first after connecting again", async () => {
    const runtime = new WebSocketRuntime("ws://device/ws", { retry: { first: 100, most: 200 } });
    open(runtime);
    FakeSocket.all[0]?.onclose?.();
    runtime.stop();
    expect(await codeOf(runtime.perform({ op: "motor.stop" }))).toBe("no-answer");
    await vi.advanceTimersByTimeAsync(100);
    expect(reopen().sent).toEqual([{ t: "stop", id: 1 }]);
  });

  test("a stop nobody confirmed is sent again, a confirmed one is not", async () => {
    const options = { timeout: 1000, retry: { first: 100, most: 100 } };
    const runtime = new WebSocketRuntime("ws://device/ws", options);
    const silent = open(runtime);
    runtime.stop();
    expect(silent.sent).toEqual([{ t: "stop", id: 1 }]);
    await vi.advanceTimersByTimeAsync(1100);
    const second = reopen();
    expect(second.sent).toEqual([{ t: "stop", id: 2 }]);
    second.deliver({ t: "ok", id: 2 });
    await vi.advanceTimersByTimeAsync(0);
    second.onclose?.();
    await vi.advanceTimersByTimeAsync(100);
    expect(reopen().sent).toEqual([]);
  });

  test("needs a usable hello on every connection before a manifest counts", async () => {
    const runtime = new WebSocketRuntime("ws://device/ws", { retry: { first: 100, most: 100 } });
    open(runtime).onclose?.();
    await vi.advanceTimersByTimeAsync(100);
    const socket = FakeSocket.all.at(-1) as FakeSocket;
    socket.onopen?.();
    const manifest = { t: "manifest", manifest: manifestOf("train") };
    socket.deliver(manifest);
    expect(runtime.status).toBe("connecting");
    socket.deliver({ t: "hello", v: "1" });
    socket.deliver(manifest);
    expect(runtime.status).toBe("incompatible");
    socket.deliver(hello);
    socket.deliver(manifest);
    expect(runtime.status).toBe("ready");
  });

  test("gives up a connection on which the device does not greet", async () => {
    const options = { timeout: 1000, retry: { first: 100, most: 100 } };
    const runtime = new WebSocketRuntime("ws://device/ws", options);
    runtime.connect();
    const mute = FakeSocket.all[0] as FakeSocket;
    mute.onopen?.();
    mute.deliver(hello);
    await vi.advanceTimersByTimeAsync(1000);
    expect(mute.closed).toBe(true);
    await vi.advanceTimersByTimeAsync(100);
    expect(FakeSocket.all).toHaveLength(2);
    const socket = reopen();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(socket.closed).toBe(false);
    expect(runtime.status).toBe("ready");
  });

  test("stays connected to a device that needs an adult", async () => {
    const runtime = new WebSocketRuntime("ws://device/ws", { timeout: 1000 });
    runtime.connect();
    const socket = FakeSocket.all[0] as FakeSocket;
    socket.onopen?.();
    socket.deliver({ ...hello, v: 2 });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(runtime.status).toBe("incompatible");
    expect(socket.closed).toBe(false);
  });

  test("gives up a connection on which the device does not answer", async () => {
    const runtime = new WebSocketRuntime("ws://device/ws", { timeout: 1000 });
    const socket = open(runtime);
    const answer = codeOf(runtime.perform({ op: "motor.stop" }));
    await vi.advanceTimersByTimeAsync(1000);
    expect(await answer).toBe("no-answer");
    expect(socket.closed).toBe(true);
    expect(runtime.status).toBe("connecting");
  });

  test("does not connect again after close", async () => {
    const runtime = new WebSocketRuntime("ws://device/ws");
    open(runtime);
    runtime.close();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(FakeSocket.all).toHaveLength(1);
  });
});
