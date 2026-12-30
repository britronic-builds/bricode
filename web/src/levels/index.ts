import type { Level } from "../core";
import type { CreateLevel } from "./level";
import { createLevel0 } from "./level0/level0";
import { createLevel1 } from "./level1/level1";
import { createLevel2 } from "./level2/level2";

export type { CreateLevel, LevelContext, LevelView } from "./level";

/** The levels that exist. A missing one is shown in the parent area, but cannot be chosen. */
export const LEVELS: Partial<Record<Level, CreateLevel>> = {
  0: createLevel0,
  1: createLevel1,
  2: createLevel2,
};
