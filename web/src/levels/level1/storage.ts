// The chains stay on this tablet, too, so that they are there at once and without a device.

import { CHAIN_COUNTS, type ChainCount, type Manifest } from "../../core";

/** As many as there are pictures with dots, and as fit beside the chain. */
export const PLACES = [1, 2, 3, 4, 5, 6] as const;
export type Place = (typeof PLACES)[number];

/** A chain as it is kept on the tablet. */
export interface StoredChain {
  /** Not checked: the devices may have changed since. */
  steps: unknown[];
  count: ChainCount;
  /** The device does not have it like this yet. */
  unsaved?: boolean;
}

/** Everything the tablet keeps for one project. */
export interface StoredChains {
  place: Place;
  chains: Partial<Record<Place, StoredChain>>;
  /** What was cleared last in a place, to bring it back. */
  cleared: Partial<Record<Place, StoredChain>>;
  /** The program that was started last, as text. */
  started?: string;
  /** Tiles that act at the same time are shown on top of each other. */
  stacked?: boolean;
}

/** Key in the storage of the browser, one per project. */
const keyOf = (manifest: Manifest) => `bricode-chain-${manifest.project.id}`;

/** Shared by all who load the same key: a view that ends may still be saving. */
const loaded = new Map<string, StoredChains>();

/** A stored chain, as far as it is usable; undefined if it is not a chain. */
function readChain(data: unknown): StoredChain | undefined {
  const { steps, count, unsaved } = (data ?? {}) as Partial<StoredChain>;
  if (!Array.isArray(steps)) return undefined;
  return {
    steps,
    count: count !== undefined && CHAIN_COUNTS.includes(count) ? count : 1,
    ...(unsaved === true && { unsaved }),
  };
}

/** Reads the storage. Whatever is missing or unusable starts empty. */
function read(key: string): StoredChains {
  let data: Partial<StoredChains>;
  try {
    data = JSON.parse(localStorage.getItem(key) ?? "{}") ?? {};
  } catch {
    data = {};
  }
  const readAll = (all: StoredChains["chains"] | undefined) => {
    const chains: StoredChains["chains"] = {};
    for (const place of PLACES) {
      const chain = readChain(all?.[place]);
      if (chain) chains[place] = chain;
    }
    return chains;
  };
  return {
    place: PLACES.find((place) => place === data.place) ?? 1,
    chains: readAll(data.chains),
    cleared: readAll(data.cleared),
    ...(typeof data.started === "string" && { started: data.started }),
    ...(data.stacked === true && { stacked: true }),
  };
}

/** Change the result and call `saveChains`. */
export function loadChains(manifest: Manifest): StoredChains {
  const key = keyOf(manifest);
  const chains = loaded.get(key) ?? read(key);
  loaded.set(key, chains);
  return chains;
}

/** Writes what `loadChains` returned back to the storage. */
export function saveChains(manifest: Manifest): void {
  const key = keyOf(manifest);
  try {
    localStorage.setItem(key, JSON.stringify(loaded.get(key)));
  } catch {
    // Private mode or a full storage: the chains hold until the page is closed.
  }
}
