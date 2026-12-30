// Editing programs. All functions return a new program and leave the given one alone, so
// that undo is only a matter of keeping the old one.

import { checkProgram } from "./program";
import type { Act, Manifest, Param, Program, Rule, Step } from "./types";

/**
 * Where a step is: the rule and the path of the runtime API. Indices from the rule's `do`;
 * inside `if` the branch comes first (0 = then, 1 = else).
 */
export interface StepPlace {
  rule: number;
  path: readonly number[];
}

/** A program with one rule that starts at once and does nothing. */
export function emptyProgram(): Program {
  return { v: 1, level: 1, rules: [{ when: { type: "start" }, do: [] }] };
}

/** The list a path leads into and the index in it. */
function locate(rule: Rule | undefined, path: readonly number[]): [Step[], number] | undefined {
  let steps: Step[] | undefined = rule?.do;
  for (let i = 0; i < path.length; i++) {
    const index = path[i] as number;
    if (!steps) return undefined;
    if (i === path.length - 1) return [steps, index];
    const step: Step | undefined = steps[index];
    if (step?.op === "repeat") steps = step.do;
    else if (step?.op === "if") steps = path[++i] === 0 ? step.then : step.else;
    else return undefined;
  }
  return undefined;
}

/** The step at a place, undefined if there is none. */
export function stepAt(program: Program, { rule, path }: StepPlace): Step | undefined {
  const found = locate(program.rules[rule], path);
  return found?.[0][found[1]];
}

/** Applies `edit` to a copy of the program, at the list and index the place leads to. */
function change(
  program: Program,
  { rule, path }: StepPlace,
  edit: (steps: Step[], index: number) => void,
): Program {
  const copy = structuredClone(program);
  const found = locate(copy.rules[rule], path);
  if (!found) throw new RangeError(`no step list at rule ${rule}, path ${path.join(".")}`);
  edit(...found);
  return copy;
}

/** Inserts a step so that it is at `place` afterwards. */
export function insertStep(program: Program, place: StepPlace, step: Step): Program {
  return change(program, place, (steps, index) => steps.splice(index, 0, structuredClone(step)));
}

/** Puts a step in the place of another. */
export function replaceStep(program: Program, place: StepPlace, step: Step): Program {
  return change(program, place, (steps, index) => steps.splice(index, 1, structuredClone(step)));
}

/** Takes a step out. */
export function removeStep(program: Program, place: StepPlace): Program {
  return change(program, place, (steps, index) => steps.splice(index, 1));
}

/** One decimal, as the format asks of everyone who writes programs. */
const tenths = (seconds: number) => Math.max(0.1, Math.round(seconds * 10) / 10);

/** Rounds all times in these steps, also in the steps inside them. */
function roundDurations(steps: Step[], manifest: Manifest): void {
  for (const step of steps) {
    if (step.op === "wait" && typeof step.time === "number") step.time = tenths(step.time);
    else if (step.op === "act") {
      for (const { name, type } of actionParams(step, manifest)) {
        const value = step.args?.[name];
        if (type === "time" && step.args && typeof value === "number") {
          step.args[name] = tenths(value);
        }
      }
    } else if (step.op === "repeat") roundDurations(step.do, manifest);
    else if (step.op === "if") {
      roundDurations(step.then, manifest);
      roundDurations(step.else ?? [], manifest);
    }
  }
}

/** The parameters the manifest names for a custom action. */
function actionParams({ dev, name }: Act, manifest: Manifest): Param[] {
  const devices = manifest.devices.filter(({ role }) => dev === undefined || role === dev);
  const actions = devices.flatMap(({ caps }) => caps.custom?.actions ?? []);
  return actions.find((action) => action.name === name)?.params ?? [];
}

/** The program as it is stored: checked, with the right `level`. Throws a Problem. */
export function finishProgram(program: Program, manifest: Manifest): Program {
  const copy = structuredClone(program);
  for (const rule of copy.rules) {
    roundDurations(rule.do, manifest);
    if (rule.when.type === "timer" && typeof rule.when.every === "number") {
      rule.when.every = tenths(rule.when.every);
    }
  }
  copy.level = checkProgram(copy, manifest);
  return copy;
}
