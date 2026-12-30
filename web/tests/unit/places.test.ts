import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { chainProgram, programChain, type Chain, type Manifest, type Step } from "../../src/core";
import { Places, SAVE_MS } from "../../src/levels/level1/places";
import type { StoredChain } from "../../src/levels/level1/storage";
import { FakeRuntime } from "../../src/runtime";
import { manifestOf } from "./spec-files";

const WAIT: Step = { op: "wait", time: "short" };
const HALT: Step = { op: "motor.stop", dev: "train1" };
const chain = (...steps: Step[]): Chain => ({ steps, count: 1 });

let projects = 0;
/** Every test has its own project, and with it its own memory of the tablet. */
function newManifest(): Manifest {
  const manifest = structuredClone(manifestOf("train"));
  manifest.project.id = `places${++projects}`;
  return manifest;
}

const settle = () => vi.advanceTimersByTimeAsync(SAVE_MS + 200);

async function open(manifest: Manifest, stored: Record<string, Chain> = {}) {
  const runtime = new FakeRuntime(manifest);
  for (const [id, it] of Object.entries(stored)) runtime.storage.set(id, chainProgram(it));
  runtime.connect();
  await settle();
  const load = vi.fn<(chain: StoredChain) => void>();
  const places = new Places(runtime, manifest, { load, update: () => undefined });
  return { runtime, places, load };
}

const kinds = (runtime: FakeRuntime) => runtime.sent.map(({ t }) => t);

describe("places", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  test("a chain becomes a program and the other way round", () => {
    for (const it of [chain(WAIT, HALT), { steps: [WAIT], count: 3 } as Chain, chain()]) {
      expect(programChain(chainProgram(it))).toEqual(it);
    }
    const nested = chainProgram(chain(WAIT, { op: "repeat", count: 2, do: [HALT] }));
    expect(programChain(nested)).toBeUndefined();
    const [rule] = chainProgram(chain(WAIT)).rules;
    if (!rule) throw new Error("no rule");
    expect(programChain({ v: 1, rules: [rule, rule] })).toBeUndefined();
  });

  test("cannot be changed before the device has said what is there", async () => {
    const { places, load } = await open(newManifest(), { p1: chain(WAIT) });
    void places.synchronize();
    expect(places.locked).toBe(true);
    await settle();
    expect(places.locked).toBe(false);
    expect(load).toHaveBeenLastCalledWith({ steps: [WAIT], count: 1 });
  });

  test("another place chosen before the device has answered keeps its chain", async () => {
    const manifest = newManifest();
    const first = await open(manifest);
    void first.places.synchronize();
    await settle();
    first.places.choose(2);
    first.places.change([WAIT], 1);
    await settle();
    first.places.choose(1);
    first.places.destroy();

    // Once with the program still on the device, once with a device that lost it.
    const devices: Record<string, Chain>[] = [{ p2: chain(WAIT) }, {}];
    for (const stored of devices) {
      const { runtime, places } = await open(manifest, stored);
      runtime.programs = [];
      void places.synchronize();
      places.choose(2);
      expect(places.locked).toBe(true);
      expect(places.chain.steps).toEqual([WAIT]);
      await settle();
      expect(places.locked).toBe(false);
      expect(places.chain).toEqual({ steps: [WAIT], count: 1 });
      expect([...runtime.storage.keys()]).toEqual(["p2"]);
      places.choose(1);
      places.destroy();
    }
  });

  test("a program that is no chain stays as it is", async () => {
    const manifest = newManifest();
    const nested = chain(WAIT, { op: "repeat", count: 2, do: [WAIT] });
    const { runtime, places } = await open(manifest, { p1: nested });
    void places.synchronize();
    await settle();
    expect(places.locked).toBe(true);
    places.choose(2);
    expect(places.locked).toBe(false);
    places.destroy();
    await settle();
    expect(runtime.storage.get("p1")).toEqual(chainProgram(nested));
  });

  test("taps in a row are stored once, with only one program on its way", async () => {
    const { runtime, places } = await open(newManifest());
    void places.synchronize();
    await settle();
    let waiting = 0;
    let most = 0;
    const request = runtime.request.bind(runtime);
    vi.spyOn(runtime, "request").mockImplementation(async (message) => {
      if (message.t !== "program.put" && message.t !== "program.run") return request(message);
      most = Math.max(most, ++waiting);
      return request(message).finally(() => waiting--);
    });
    places.change([WAIT], 1);
    places.change([WAIT, WAIT], 1);
    await settle();
    expect(kinds(runtime)).toEqual(["program.list", "program.put"]);

    places.change([WAIT], 1);
    places.choose(2);
    places.change([HALT], 1);
    places.choose(3);
    void places.request({ t: "program.run", data: chainProgram(chain(WAIT)) });
    await settle();
    expect(kinds(runtime).slice(2)).toEqual(["program.put", "program.put", "program.run"]);
    expect(most).toBe(1);
    expect([...runtime.storage.keys()]).toEqual(["p1", "p2"]);
    // Back at once: the device may not have sent its new list yet.
    places.choose(1);
    await settle();
    expect(places.chain).toEqual({ steps: [WAIT], count: 1 });
  });

  test("a device that lost everything gets it back, an emptied place stays empty", async () => {
    const manifest = newManifest();
    const first = await open(manifest);
    void first.places.synchronize();
    await settle();
    first.places.change([WAIT], 1);
    first.places.choose(2);
    first.places.change([HALT], 1);
    await settle();
    first.places.destroy();

    const second = await open(manifest);
    void second.places.synchronize();
    await settle();
    expect([...second.runtime.storage.keys()]).toEqual(["p1", "p2"]);
    second.places.destroy();

    const third = await open(manifest, { p1: chain(WAIT) });
    void third.places.synchronize();
    await settle();
    expect(third.places.chain).toEqual({ steps: [], count: 1 });
    expect([...third.runtime.storage.keys()]).toEqual(["p1"]);
  });

  test("a cleared place can be brought back until something new is in it", async () => {
    const { runtime, places } = await open(newManifest(), { p1: chain(HALT) });
    void places.synchronize();
    await settle();
    expect(places.canRestore).toBe(false);
    places.clear();
    await settle();
    expect(runtime.storage.size).toBe(0);
    expect(places.canRestore).toBe(true);
    places.change([WAIT], 1);
    expect(places.canRestore).toBe(false);
    places.restore();
    expect(places.chain.steps).toEqual([WAIT]);
    places.change([], 1);
    places.restore();
    await settle();
    expect(places.chain.steps).toEqual([HALT]);
    expect(runtime.storage.get("p1")?.rules[0]?.do).toEqual([HALT]);
  });

  test("what was built without a connection is stored with the next one", async () => {
    const { runtime, places } = await open(newManifest(), { p1: chain(HALT) });
    void places.synchronize();
    await settle();
    runtime.close();
    places.change([WAIT], 1);
    await settle();
    expect(places.isUnsaved(1)).toBe(false);
    runtime.connect();
    await settle();
    expect(runtime.storage.get("p1")?.rules[0]?.do).toEqual([WAIT]);
  });

  test("says when the device does not take it, and tries again", async () => {
    const { runtime, places } = await open(newManifest());
    void places.synchronize();
    await settle();
    places.change([{ op: "motor.stop", dev: "gone" }], 1);
    await settle();
    expect(places.isUnsaved(1)).toBe(true);
    expect(places.isFilled(1)).toBe(true);
    places.change([WAIT], 1);
    await settle();
    expect(places.isUnsaved(1)).toBe(false);
    expect([...runtime.storage.keys()]).toEqual(["p1"]);
  });
});
