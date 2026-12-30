// Six places for chains. What is built in a place is stored on the device by itself, so that it
// can be started there without the tablet. There is nothing to press and nothing to overwrite.

import { chainProgram, finishProgram, programChain, type Chain, type Manifest } from "../../core";
import { RequestError, type Request, type Runtime } from "../../runtime";
import { loadChains, PLACES, saveChains, type Place, type StoredChain } from "./storage";

/** A child that is still building should not cause a message with every tap. */
export const SAVE_MS = 800;

/** ID of the program on the device. */
export const programOf = (place: Place) => `p${place}`;

/** What an empty place holds. */
const EMPTY: StoredChain = { steps: [], count: 1 };
/** For comparing two chains. */
const contentOf = ({ steps, count }: StoredChain) => JSON.stringify([steps, count]);

/** Shared by all views: one that ends may still be saving. */
const queues = new WeakMap<Runtime, Promise<unknown>>();

/** How the level learns that the places changed. */
export interface PlacesListener {
  /** Another chain is in the chosen place now. */
  load(chain: StoredChain): void;
  /** `locked`, `isFilled`, `isUnsaved` or the chosen place changed. */
  update(): void;
}

/** The chains of all places: on this tablet, and kept in step with the programs on the device. */
export class Places {
  /**
   * The chosen place must not be changed: the device has not said yet what is in it, or it is
   * something that no chain can show.
   */
  locked = false;
  private readonly data;
  private readonly failed = new Set<Place>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Stored just now, and not in the list of the device yet. */
  private readonly fresh = new Set<Place>();
  private stores = true;
  /** The device has said in this connection which programs it has. */
  private listed = false;
  private loads = 0;
  private destroyed = false;
  private readonly ends: (() => void)[];

  constructor(
    private readonly runtime: Runtime,
    private readonly manifest: Manifest,
    private readonly listener: PlacesListener,
  ) {
    this.data = loadChains(manifest);
    this.ends = [
      runtime.on("programs", () => {
        this.fresh.clear();
        listener.update();
      }),
      // Connected again: meanwhile anything may have happened to the device.
      runtime.on("status", (status) => {
        if (status === "ready") void this.synchronize();
      }),
    ];
  }

  get place(): Place {
    return this.data.place;
  }
  get chain(): StoredChain {
    return this.data.chains[this.place] ?? EMPTY;
  }
  get started(): string | undefined {
    return this.data.started;
  }
  set started(text: string | undefined) {
    if (text === undefined) delete this.data.started;
    else this.data.started = text;
    saveChains(this.manifest);
  }

  /** How this tablet shows the chains; the chains themselves do not know it. */
  get stacked(): boolean {
    return this.data.stacked ?? false;
  }
  set stacked(on: boolean) {
    this.data.stacked = on;
    saveChains(this.manifest);
  }

  /** Whether something is in this place, here or on the device. */
  isFilled(place: Place): boolean {
    const chain = this.data.chains[place];
    return chain?.unsaved
      ? chain.steps.length > 0
      : this.isOnDevice(place) || !!chain?.steps.length;
  }
  /** The device did not take it. It is tried again with the next change or connection. */
  isUnsaved(place: Place): boolean {
    return this.failed.has(place);
  }

  /** Switches to another place and shows its chain. */
  choose(place: Place): void {
    if (place === this.place) return;
    this.flush();
    this.data.place = place;
    saveChains(this.manifest);
    this.listener.load(this.chain);
    // Before that, a place that is not in the list is not empty. `synchronize` loads it then.
    if (this.listed) void this.load();
  }

  /** The child changed the chain in the chosen place. */
  change(steps: unknown[], count: Chain["count"]): void {
    if (contentOf(this.chain) === contentOf({ steps, count })) return;
    this.data.chains[this.place] = { steps, count, unsaved: true };
    saveChains(this.manifest);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_MS);
    this.listener.update();
  }

  /** An empty place still knows the chain that `clear` took out of it. */
  get canRestore(): boolean {
    return this.chain.steps.length === 0 && this.data.cleared[this.place] !== undefined;
  }

  /** Takes everything out of the chosen place. */
  clear(): void {
    const { steps, count } = this.chain;
    if (steps.length === 0) return;
    this.data.cleared[this.place] = { steps, count };
    this.change([], 1);
    this.listener.load(this.chain);
  }

  /** Brings back what `clear` took out. */
  restore(): void {
    const { [this.place]: chain, ...others } = this.data.cleared;
    if (!chain || !this.canRestore) return;
    this.data.cleared = others;
    this.change(chain.steps, chain.count);
    this.listener.load(this.chain);
  }

  /**
   * Sends requests with a program one after the other: a small device has room for only one long
   * message, and one that gets lost makes it stop everything.
   */
  request(message: Request | (() => Request | undefined)): Promise<unknown> {
    const result = (queues.get(this.runtime) ?? Promise.resolve()).then(() => {
      const request = typeof message === "function" ? message() : message;
      return request && this.runtime.request(request);
    });
    queues.set(
      this.runtime,
      result.catch(() => undefined),
    );
    return result;
  }

  /** Call once in the beginning; afterwards it happens by itself. */
  async synchronize(): Promise<void> {
    this.listed = false;
    this.setLocked(true);
    const load = ++this.loads;
    try {
      // What came with the greeting may not have arrived yet.
      await this.runtime.request({ t: "program.list" });
    } catch (error) {
      if (load !== this.loads) return;
      // Without an answer the connection is gone, and this happens again with the next one.
      if (error instanceof RequestError && error.code === "no-answer") return;
      // The device stores nothing. Then this tablet is all there is.
      this.stores = false;
      this.listed = true;
      this.setLocked(false);
      return;
    }
    this.stores = true;
    if (this.destroyed || load !== this.loads) return;
    this.listed = true;
    // A new file system, or another device: the tablet brings back what it knows.
    const isNew = !PLACES.some((place) => this.isOnDevice(place));
    for (const place of PLACES) {
      const chain = this.data.chains[place];
      if (isNew && chain && chain.steps.length > 0) chain.unsaved = true;
      if (chain?.unsaved) void this.save(place);
    }
    await this.load();
  }

  destroy(): void {
    this.destroyed = true;
    for (const end of this.ends) end();
    this.flush();
  }

  /** Whether the device lists a program for this place. */
  private isOnDevice(place: Place): boolean {
    const { programs } = this.runtime;
    return this.fresh.has(place) || programs.some(({ program }) => program === programOf(place));
  }

  /** Locks or unlocks the chosen place and tells the listener. */
  private setLocked(locked: boolean): void {
    this.locked = locked;
    if (!this.destroyed) this.listener.update();
  }

  /** Brings the chosen place in line with the device. */
  private async load(): Promise<void> {
    const load = ++this.loads;
    const { place } = this;
    const show = (chain: StoredChain) => {
      const changed = contentOf(chain) !== contentOf(this.chain);
      this.data.chains[place] = chain;
      saveChains(this.manifest);
      if (changed) this.listener.load(chain);
    };
    if (this.chain.unsaved || !this.stores) {
      // Newer than what the device has.
    } else if (!this.isOnDevice(place)) {
      // Emptied on another tablet.
      show(EMPTY);
    } else {
      this.setLocked(true);
      let chain: Chain | undefined;
      try {
        const answer = await this.runtime.request({ t: "program.get", program: programOf(place) });
        if (answer.t === "program") chain = programChain(answer.data);
      } catch (error) {
        // Deleted at this moment.
        if (error instanceof RequestError && error.code === "not-found") chain = EMPTY as Chain;
      }
      if (this.destroyed || load !== this.loads || !chain) return;
      show({ steps: [...chain.steps], count: chain.count });
    }
    this.setLocked(false);
  }

  /** Stores the chosen place now instead of after the delay. */
  private flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.chain.unsaved) void this.save(this.place);
  }

  /** Stores the chain of a place on the device, or deletes its program if the chain is empty. */
  private async save(place: Place): Promise<void> {
    if (!this.stores) return;
    const { chains } = this.data;
    let sent = "";
    let stored = false;
    try {
      await this.request(() => {
        const chain = chains[place];
        if (!chain?.unsaved) return undefined;
        sent = contentOf(chain);
        const program = programOf(place);
        if (chain.steps.length === 0) return { t: "program.delete", program };
        // Throws if a device is missing: later the chain may fit again.
        const data = finishProgram(chainProgram(chain as Chain), this.manifest);
        stored = true;
        return { t: "program.put", program, data };
      });
    } catch (error) {
      if (!(error instanceof RequestError && error.code === "not-found")) {
        // Without a connection it is only late.
        if (!(error instanceof RequestError && error.code === "no-answer")) this.failed.add(place);
        if (!this.destroyed) this.listener.update();
        return;
      }
    }
    this.failed.delete(place);
    if (stored) this.fresh.add(place);
    const now = chains[place];
    if (now?.unsaved && contentOf(now) === sent) {
      delete now.unsaved;
      saveChains(this.manifest);
    }
    if (!this.destroyed) this.listener.update();
  }
}
