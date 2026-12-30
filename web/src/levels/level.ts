import type { ImmediateAction, Manifest } from "../core";
import type { Runtime } from "../runtime";
import type { Icons } from "../ui/icons";

/** What a level gets from the editor around it. */
export interface LevelContext {
  runtime: Runtime;
  manifest: Manifest;
  icons: Icons;
  /** Reads a text aloud if that is switched on. */
  say(text: string): void;
}

/** What a level shows. It is created again if the manifest, the language or the pictures change. */
export interface LevelView {
  element: HTMLElement;
  /** Goes into the bar around the stop button: always there, wherever the child is. */
  bar?: HTMLElement;
  destroy(): void;
}

export type CreateLevel = (context: LevelContext) => LevelView;
/** Fulfilled when the device has answered. Never rejected: the card shows that it failed. */
export type Perform = (action: ImmediateAction) => Promise<void>;
