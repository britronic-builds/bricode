// Six places for programs, the same ones on levels 1 and 2. What is built in a place is stored on the device by itself, so that it
// can be started there without the tablet. There is nothing to press and nothing to overwrite.

import { finishProgram, programRows, rowsProgram, type Manifest, type Row } from "../../core";
import { RequestError, type Request, type Runtime } from "../../runtime";
import {
  isEmpty,
  loadPlaces,
  PLACES,
  savePlaces,
  type Place,
  type StoredProgram,
  type StoredRow,
} from "./storage";

/** A child that is still building should not cause a message with every tap. */
export const SAVE_MS = 800;

/** ID of the program on the device. */
export const programOf = (place: Place) => `p${place}`;

/** What an empty place holds. */
const EMPTY: StoredProgram = { rows: [] };
/** For comparing two programs. */
const contentOf = (program: StoredProgram) => JSON.stringify(isEmpty(program) ? [] : program.rows);

/** Shared by all views: one that ends may still be saving. */
const queues = new WeakMap<Runtime, Promise<unknown>>();

/** How the level learns that the places changed. */
export interface PlacesListener {
  /** Another program is in the chosen place now. */
  load(program: StoredProgram): void;
  /** `locked`, `isFilled`, `isUnsaved` or the chosen place changed. */
  update(): void;
}

/** The programs of all places: on this tablet, and kept in step with the programs on the device. */
export class Places {
  /**
   * The chosen place must not be changed: the device has not said yet what is in it, or it is
   * something that no row can show.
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
    this.data = loadPlaces(manifest);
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
  get program(): StoredProgram {
    return this.data.chains[this.place] ?? EMPTY;
  }
  /** Whether the chosen place is empty. */
  get isClear(): boolean {
    return isEmpty(this.program);
  }
  get started(): string | undefined {
    return this.data.started;
  }
  set started(text: string | undefined) {
    if (text === undefined) delete this.data.started;
    else this.data.started = text;
    savePlaces(this.manifest);
  }

  /** How this tablet shows the chains; the programs themselves do not know it. */
  get stacked(): boolean {
    return this.data.stacked ?? false;
  }
  set stacked(on: boolean) {
    this.data.stacked = on;
    savePlaces(this.manifest);
  }

  /** Whether something is in this place, here or on the device. */
  isFilled(place: Place): boolean {
    const program = this.data.chains[place] ?? EMPTY;
    return !isEmpty(program) || (!program.unsaved && this.isOnDevice(place));
  }
  /** The device did not take it. It is tried again with the next change or connection. */
  isUnsaved(place: Place): boolean {
    return this.failed.has(place);
  }

  /** Switches to another place and shows its program. */
  choose(place: Place): void {
    if (place === this.place) return;
    this.flush();
    this.data.place = place;
    savePlaces(this.manifest);
    this.listener.load(this.program);
    // Before that, a place that is not in the list is not empty. `synchronize` loads it then.
    if (this.listed) void this.load();
  }

  /** The child changed the program in the chosen place. */
  change(rows: StoredRow[]): void {
    if (contentOf(this.program) === contentOf({ rows })) return;
    this.data.chains[this.place] = { rows, unsaved: true };
    savePlaces(this.manifest);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.flush(), SAVE_MS);
    this.listener.update();
  }

  /** An empty place still knows the program that `clear` took out of it. */
  get canRestore(): boolean {
    return this.isClear && this.data.cleared[this.place] !== undefined;
  }

  /** Takes everything out of the chosen place. */
  clear(): void {
    if (this.isClear) return;
    this.data.cleared[this.place] = { rows: this.program.rows };
    this.change([]);
    this.listener.load(this.program);
  }

  /** Brings back what `clear` took out. */
  restore(): void {
    const { [this.place]: program, ...others } = this.data.cleared;
    if (!program || !this.canRestore) return;
    this.data.cleared = others;
    this.change(program.rows);
    this.listener.load(this.program);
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
      const program = this.data.chains[place];
      if (isNew && program && !isEmpty(program)) program.unsaved = true;
      if (program?.unsaved) void this.save(place);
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
    const show = (program: StoredProgram) => {
      const changed = contentOf(program) !== contentOf(this.program);
      this.data.chains[place] = program;
      savePlaces(this.manifest);
      if (changed) this.listener.load(program);
    };
    if (this.program.unsaved || !this.stores) {
      // Newer than what the device has.
    } else if (!this.isOnDevice(place)) {
      // Emptied on another tablet.
      show(EMPTY);
    } else {
      this.setLocked(true);
      let rows: StoredRow[] | undefined;
      try {
        const answer = await this.runtime.request({ t: "program.get", program: programOf(place) });
        if (answer.t === "program") rows = programRows(answer.data);
      } catch (error) {
        // Deleted at this moment.
        if (error instanceof RequestError && error.code === "not-found") rows = [];
      }
      if (this.destroyed || load !== this.loads || !rows) return;
      show({ rows });
    }
    this.setLocked(false);
  }

  /** Stores the chosen place now instead of after the delay. */
  private flush(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (this.program.unsaved) void this.save(this.place);
  }

  /** Stores what is in a place on the device, or deletes the program if the place is empty. */
  private async save(place: Place): Promise<void> {
    if (!this.stores) return;
    const { chains } = this.data;
    let sent = "";
    let stored = false;
    try {
      await this.request(() => {
        const content = chains[place];
        if (!content?.unsaved) return undefined;
        sent = contentOf(content);
        const program = programOf(place);
        if (isEmpty(content)) return { t: "program.delete", program };
        // Throws if a device is missing: later the program may fit again.
        const data = finishProgram(rowsProgram(content.rows as Row[]), this.manifest);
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
      savePlaces(this.manifest);
    }
    if (!this.destroyed) this.listener.update();
  }
}
