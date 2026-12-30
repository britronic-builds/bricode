// The programs stay on this tablet, too, so that they are there at once and without a device.

import { CHAIN_COUNTS, type ChainCount, type Manifest } from "../../core";

/** As many as there are pictures with dots, and as fit beside the chain. */
export const PLACES = [1, 2, 3, 4, 5, 6] as const;
export type Place = (typeof PLACES)[number];

/** A row as it is kept on the tablet. Not checked: the devices may have changed since. */
export interface StoredRow {
  when: unknown;
  steps: readonly unknown[];
  count: ChainCount;
}

/** What is in a place: a chain is a single row that begins with the start. */
export interface StoredProgram {
  rows: StoredRow[];
  /** The device does not have it like this yet. */
  unsaved?: boolean;
}

export const START = { type: "start" } as const;

export const isStart = ({ when }: StoredRow): boolean =>
  (when as { type?: unknown } | null)?.type === START.type;

/** Whether there is nothing in these rows: a start without steps does not count. */
export const isEmpty = ({ rows }: StoredProgram): boolean =>
  rows.length === 0 || (rows.length === 1 && rows.every((r) => isStart(r) && !r.steps.length));

/** Everything the tablet keeps for one project. */
export interface StoredPlaces {
  place: Place;
  chains: Partial<Record<Place, StoredProgram>>;
  /** What was cleared last in a place, to bring it back. */
  cleared: Partial<Record<Place, StoredProgram>>;
  /** The program that was started last, as text. */
  started?: string;
  /** Tiles that act at the same time are shown on top of each other. */
  stacked?: boolean;
}

/** Key in the storage of the browser, one per project. */
const keyOf = (manifest: Manifest) => `bricode-chain-${manifest.project.id}`;

/** Shared by all who load the same key: a view that ends may still be saving. */
const loaded = new Map<string, StoredPlaces>();

/**
 * A stored program, as far as it is usable; undefined if there is none. Up to version 0.1.0 it was
 * a single chain without `rows`. An update of the device can delete the programs there, so the
 * tablet must still know them.
 */
function readProgram(data: unknown): StoredProgram | undefined {
  const { steps, count, unsaved, ...stored } = (data ?? {}) as Partial<StoredProgram & StoredRow>;
  const rows = stored.rows ?? [{ when: START, steps, count } as StoredRow];
  if (!Array.isArray(rows) || !rows.every((row) => Array.isArray(row?.steps))) return undefined;
  return {
    rows: rows.map(({ when, steps, count }) => ({
      when,
      steps,
      count: CHAIN_COUNTS.includes(count) ? count : 1,
    })),
    ...(unsaved === true && { unsaved }),
  };
}

/** Reads the storage. Whatever is missing or unusable starts empty. */
function read(key: string): StoredPlaces {
  let data: Partial<StoredPlaces>;
  try {
    data = JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
  } catch {
    data = {};
  }
  const readAll = (all: StoredPlaces["chains"] | undefined) => {
    const programs: StoredPlaces["chains"] = {};
    for (const place of PLACES) {
      const program = readProgram(all?.[place]);
      if (program) programs[place] = program;
    }
    return programs;
  };
  return {
    place: PLACES.find((place) => place === data.place) ?? 1,
    chains: readAll(data.chains),
    cleared: readAll(data.cleared),
    ...(typeof data.started === "string" && { started: data.started }),
    ...(data.stacked === true && { stacked: true }),
  };
}

/** Change the result and call `savePlaces`. */
export function loadPlaces(manifest: Manifest): StoredPlaces {
  const key = keyOf(manifest);
  const places = loaded.get(key) ?? read(key);
  loaded.set(key, places);
  return places;
}

/** Writes what `loadPlaces` returned back to the storage. */
export function savePlaces(manifest: Manifest): void {
  const key = keyOf(manifest);
  try {
    localStorage.setItem(key, JSON.stringify(loaded.get(key)));
  } catch {
    // Private mode or a full storage: the programs hold until the page is closed.
  }
}
