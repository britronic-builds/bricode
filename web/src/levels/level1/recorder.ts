// Turns what somebody does by hand into the steps of a chain, with the same speeds and pauses.

import { speedsOf, takesTime, type ImmediateAction, type Manifest, type Step } from "../../core";

/**
 * A slider sends ten values per second. Speeds are joined as long as the motor is never further
 * off than this, in percent times seconds. The higher ones are only used if the chain gets too
 * long otherwise.
 */
const TOLERANCES = [2, 5, 10, 20, 50, 100];
/** What is not made up for right afterwards counts this many times as much. */
const LASTING = 5;
/** The longest pause a program can have, in tenths of a second. */
const MAX_WAIT = 36000;

/** An action and the time it was sent at. */
interface Entry {
  at: number;
  step: Step;
}

/** An entry of a motor: how fast it is from now on; negative is backwards. */
interface Move extends Entry {
  speed: number;
}

/** Collects the actions of one recording and builds the chain from them. */
export class Recorder {
  private entries: Entry[] = [];

  constructor(
    private readonly manifest: Manifest,
    /** Whether a chain may be this long. */
    private readonly fits: (steps: Step[]) => boolean,
    private readonly now: () => number = () => performance.now(),
  ) {}

  get empty(): boolean {
    return this.entries.length === 0;
  }

  /** Call when the action is sent. The result takes it back, if it did not work. */
  add(action: ImmediateAction): () => void {
    const entry: Entry = { at: this.now(), step: structuredClone(action) as Step };
    this.entries.push(entry);
    return () => {
      this.entries = this.entries.filter((it) => it !== entry);
    };
  }

  /** The motors that are running now, by role. */
  running(): string[] {
    return [...this.moves(this.entries)].flatMap(([dev, moves]) =>
      moves.at(-1)?.speed ? [dev] : [],
    );
  }

  /** The chain so far; undefined if there is no room for more. */
  steps(): Step[] | undefined {
    // In the end the motors have to be stopped, and that needs room, too.
    return this.build(this.closed()) && this.build(this.entries);
  }

  /** The whole chain. It leaves no motor running. */
  finish(): Step[] {
    for (;;) {
      const steps = this.build(this.closed());
      if (steps) return steps;
      this.entries.pop();
    }
  }

  /** The entries with a stop for every motor that is still running. */
  private closed(): Entry[] {
    const at = this.now();
    const stops = this.running().map((dev): Entry => ({ at, step: { op: "motor.stop", dev } }));
    return [...this.entries, ...stops];
  }

  /** The shortest chain that is precise enough and fits; undefined if none fits. */
  private build(entries: readonly Entry[]): Step[] | undefined {
    for (const tolerance of TOLERANCES) {
      const steps = this.withPauses(this.simplify(entries, tolerance));
      if (steps.length === 0 || this.fits(steps)) return steps;
    }
    return undefined;
  }

  /** The entries of each motor, in the order of time. */
  private moves(entries: readonly Entry[]): Map<string, Move[]> {
    const result = new Map<string, Move[]>();
    for (const { at, step } of entries) {
      if ((step.op !== "motor.run" && step.op !== "motor.stop") || step.dev === undefined) continue;
      const moves = result.get(step.dev) ?? [];
      result.set(step.dev, moves);
      moves.push({ at, step, speed: this.speedOf(step) });
    }
    return result;
  }

  /** The speed a motor step asks for, in percent; negative is backwards. */
  private speedOf(step: Step): number {
    if (step.op !== "motor.run") return 0;
    const cap = this.manifest.devices.find(({ role }) => role === step.dev)?.caps.motor;
    const { speed, dir } = step;
    const percent =
      typeof speed === "number"
        ? speed
        : typeof speed === "string"
          ? (speedsOf(cap ?? {})[speed] ?? 0)
          : 0;
    const max = cap?.max ?? 100;
    return Math.min(max, Math.max(-max, percent)) * (dir === "rev" ? -1 : 1);
  }

  /** Joins the speeds of each motor and puts all entries back into the order of time. */
  private simplify(entries: readonly Entry[], tolerance: number): Entry[] {
    const motors = this.moves(entries);
    const others = entries.filter(
      ({ step }) => step.op !== "motor.run" && step.op !== "motor.stop",
    );
    const all = [...motors.values()].flatMap((moves) => joined(moves, tolerance));
    return [...others, ...all].sort((a, b) => a.at - b.at);
  }

  /** Puts a pause between the steps that is as long as the time between the actions. */
  private withPauses(entries: readonly Entry[]): Step[] {
    const steps: Step[] = [];
    const start = entries[0]?.at ?? 0;
    let last = 0;
    let previous: Step | undefined;
    for (const { at, step } of entries) {
      if (previous) {
        // Counted from the start, so that rounding does not add up. Without any pause the
        // minimum time of the engine would apply, and that is longer.
        const time = Math.max(Math.round((at - start) / 100), last + 1);
        // How long a child takes at the device is different every time: the chain waits for it.
        if (!takesTime(previous, this.manifest)) {
          steps.push({ op: "wait", time: Math.min(time - last, MAX_WAIT) / 10 });
        }
        last = time;
      }
      steps.push(step);
      previous = step;
    }
    return steps;
  }
}

/**
 * Joins speeds of one motor, those first that matter least. A stop and a change of direction
 * always stay.
 *
 * A speed between its neighbours is replaced by both of them, each for as long as it takes to get
 * equally far in the same time. Just leaving it out would make a train that starts or slows down
 * gradually go too far. This also holds for a motor that does not move below a certain speed, as
 * long as both neighbours are above it.
 */
function joined(moves: readonly Move[], tolerance: number): Move[] {
  const result = moves.map((move) => ({ ...move }));
  for (;;) {
    let best: { index: number; cost: number; until: number } | undefined;
    result.forEach(({ at, speed }, index) => {
      const before = result[index - 1]?.speed ?? 0;
      const next = result[index + 1];
      // `until`: how long the speed before stays, then the next one begins.
      const consider = (cost: number, until: number) => {
        if (cost <= tolerance && (!best || cost < best.cost)) best = { index, cost, until };
      };
      // Nothing changed.
      if (speed === before) consider(0, next?.at ?? at);
      if (!next || speed === 0 || speed === before) return;
      const after = next.speed;
      const time = next.at - at;
      const staysBefore = before * speed > 0;
      const staysAfter = after * speed > 0;
      if (staysBefore && staysAfter && (speed - before) * (after - speed) > 0) {
        const first = (time * (after - speed)) / (after - before);
        consider((Math.abs(speed - before) * first) / 1000, at + first);
        return;
      }
      if (staysBefore) consider((LASTING * Math.abs(speed - before) * time) / 1000, next.at);
      if (staysAfter) consider((LASTING * Math.abs(speed - after) * time) / 1000, at);
    });
    if (!best) return result;
    const { index, until } = best;
    const next = result[index + 1];
    if (next) next.at = until;
    result.splice(index, 1);
  }
}

/** Whether a chain was recorded and not changed since by adding pauses of the shelf. */
export function isRecorded(steps: readonly Step[]): boolean {
  const pauses = steps.flatMap((step) => (step.op === "wait" ? [step.time] : []));
  return pauses.length > 0 && pauses.every((time) => typeof time === "number");
}
