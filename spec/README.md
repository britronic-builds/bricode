# Contracts

What engine, editor and embedding projects agree on. The meaning is described in `docs/`;
this directory holds everything a machine can check.

| File | Contract | Meaning |
|---|---|---|
| `program.schema.json` | Program format | [docs/program-format.md](../docs/program-format.md) |
| `manifest.schema.json` | Device manifest | [docs/device-manifest.md](../docs/device-manifest.md) |
| `api.schema.json` | Runtime API, one message | [docs/runtime-api.md](../docs/runtime-api.md) |
| `vectors/vector.schema.json` | Test vector | below |

The schemas are JSON Schema 2020-12 and refer to each other by relative file name. Their
`$id` starts with `https://bricode.invalid/` on purpose: it is a name, not an address.
Unknown extra fields are valid everywhere; readers ignore them.

Check everything:

```sh
cd tools/check-spec && npm ci && npm run check
```

## Rules beyond the schemas

A document is valid if it matches its schema **and** these rules. The code is the one an
engine reports (`error.code` in the runtime API). If a document has several problems, a
reader may report any of them.

Programs, against a manifest:

| Rule | Code |
|---|---|
| The text is JSON and at most 16384 bytes long | `bad-json`, `too-large` |
| At most 256 steps, counting inner steps and `repeat`/`if` themselves | `too-many-steps` |
| Steps are nested at most 8 deep; steps directly in a rule are at depth 1 | `too-deep` |
| Expressions are nested at most 8 objects deep | `too-deep` |
| At most 32 different variable names | `too-many-variables` |
| `dev` is a role in the manifest | `unknown-role` |
| The device has the capability of the step, trigger or expression | `missing-capability` |
| Without `dev` exactly one device matches: by capability, for `act` and `event` also by name | `missing-capability`, `ambiguous-role`, `unknown-value` |
| Colours, positions, sounds, buttons, readings, custom actions and events are in the manifest | `unknown-value` |
| Symbols for speed and brightness are offered by the device | `unknown-value` |
| A numeric position lies between `min` and `max` | `out-of-range` |
| Speed is not negative (after `dir`) if the motor or parameter has no `reverse` | `out-of-range` |
| `args` has a fitting value for every parameter of the custom action | `bad-field`, `unknown-value`, `out-of-range` |
| The level computed from the content is at most `maxLevel` | `unsupported-level` |

Violations the schema finds as well also have fixed codes: `bad-version`, `bad-field`,
`too-many-rules`, `unknown-op`, `unknown-trigger`, `unknown-value` (symbol the format does
not have) and `out-of-range`.

Manifests:

| Rule | Code |
|---|---|
| Roles are unique | `duplicate-name` |
| Names are unique within sounds, buttons, actions, events and the parameters of an action | `duplicate-name` |
| `min` is below `max` | `out-of-range` |
| Positions lie between `min` and `max` | `out-of-range` |
| `safe` is one of the positions | `unknown-value` |
| `until` of an action is an event of the same device | `unknown-value` |
| `near` and `far` lie in the range of `distance`, and `far` is not below `near` | `out-of-range` |

Rules for behaviour that no document can violate (rate limits, order of messages, who
answers what) are in [docs/runtime-api.md](../docs/runtime-api.md). Writers additionally
keep `level` correct and durations at one decimal; readers ignore the first and round the
second.

## Examples

- `examples/manifests/`: a railway (`train`), fairy lights (`lights`, level 2 at most, uses
  the defaults for symbols), a robot arm (`arm`) and a train with a touch display and lamps
  (`station`: actions that wait for the child, light effects) and one with as many tiles as a
  screen can take and a remote control (`railway`).
- `examples/programs/<manifest>/`: programs for that manifest; the file name starts with the
  level.
- `examples/api/`: a session, message by message.
- `examples/invalid/`: documents that must be rejected.

An invalid example has this form:

| Field | Content |
|---|---|
| `kind` | `program`, `manifest`, `api` or `vector` |
| `manifest` | for programs: name of the manifest to check against |
| `document` or `text` | the document, or its text if it is not JSON |
| `padTo` | append spaces to the document's text up to this number of bytes |
| `expect.by` | `schema` if the schema already rejects it, `rule` if only a rule above does |
| `expect.code`, `expect.at` | code and location; every reader has to agree on them |
| `expect.message` | text of `check-spec`; other readers may word it differently |

`at` is missing where only the schema found the problem in a manifest or message. Examples of
kind `vector` test `check-spec` itself; their code `bad-vector` is not part of the API.

## Test vectors

One file per vector in `vectors/level<n>/`, where `<n>` is the level of the program. A vector
says which actions the host receives, and when, for a manifest, a program and a series of
events.

| Field | Content |
|---|---|
| `description` | what the vector shows |
| `manifest` | name of a file in `examples/manifests/`, or a complete manifest |
| `program` | the program |
| `before` | sensor events reported before the start |
| `events` | what happens during the run, in order of time |
| `until` | time of the last tick |
| `expect.actions` | every action given to the host, complete and in this order |
| `expect.run` | run state after the tick at `at`; checkpoints, not every change |
| `allowUnknown` | the program contains unknown fields on purpose |

Times are milliseconds since the start and multiples of 10.

Events: `color` (`none` = no colour), `value` (a reading), `button`, `event` report
something to the engine. `start` and `stop` are the buttons in the editor, `do` is an
immediate action. `fail` tells the simulated host to report failure for a device from now
on, or success again.

A runner does this:

1. Load manifest and program. Report the events in `before`.
2. Start the program.
3. For t = 0, 10, 20 … `until`: apply the events with `at` = t in their order, then call
   `tick(t)`, then compare the run state if `expect.run` has an entry for t.
4. Compare all recorded actions with `expect.actions`.

`start`, `stop`, `do` and `fail` act at once; reported events are handled in the tick.
A second `start` does not set the clock back.

Expected actions are resolved: percent, position values, seconds and names instead of
symbols, and always `dev`. `ok: false` marks an action whose failure the host reported.
`sound.stop` exists only as an action on stop, not as a step. Compare numbers in `args`
with a tolerance of 0.001. In `expect.run` a missing `failed` means: empty.

`check-spec` checks form and consistency of the vectors but does not execute them, because
there is only one interpreter: the engine. Its test runner is the proof.

## Changing a contract

Follow `CLAUDE.md`: vector or example first, then schema, `docs/`, `docs/decisions.md` and
`CHANGELOG.md` in the same commit. After adding files run `npm run coverage` in
`tools/check-spec`.

## Coverage

Where each element of the format is used. Generated by `npm run coverage`; `check-spec`
fails if an element is unused or this list is outdated.

<!-- coverage:start -->

**Triggers**

| Element | Files | For example |
|---|---|---|
| `when start` | 67 | `examples/programs/arm/2-pick-and-place.json`, `examples/programs/lights/1-good-night.json` |
| `when color` | 12 | `examples/programs/train/2-red-means-stop.json`, `examples/programs/train/3-three-laps.json` |
| `when near` | 6 | `examples/programs/train/2-red-means-stop.json`, `vectors/level2/03-state-before-start.json` |
| `when far` | 2 | `vectors/level2/12-near-far-hysteresis.json`, `vectors/level2/13-first-reading.json` |
| `when button` | 6 | `examples/programs/lights/2-button-lights.json`, `examples/programs/railway/2-remote-control.json` |
| `when event` | 5 | `examples/programs/arm/3-slow-near-the-hand.json`, `examples/programs/train/2-red-means-stop.json` |
| `when timer` | 4 | `examples/programs/arm/3-slow-near-the-hand.json`, `vectors/level3/07-timer.json` |
| `when message` | 4 | `examples/programs/train/3-three-laps.json`, `vectors/level3/04-message.json` |

**Steps**

| Element | Files | For example |
|---|---|---|
| `motor.run` | 43 | `examples/programs/arm/3-slow-near-the-hand.json`, `examples/programs/railway/1-lights-and-horn.json` |
| `motor.stop` | 26 | `examples/programs/railway/1-lights-and-horn.json`, `examples/programs/railway/2-remote-control.json` |
| `wait` | 53 | `examples/programs/arm/2-pick-and-place.json`, `examples/programs/arm/3-slow-near-the-hand.json` |
| `light.set` | 10 | `examples/programs/lights/1-good-night.json`, `examples/programs/lights/2-button-lights.json` |
| `rgb.set` | 30 | `examples/programs/lights/1-rainbow.json`, `examples/programs/lights/2-button-lights.json` |
| `sound.play` | 26 | `examples/programs/lights/2-button-lights.json`, `examples/programs/railway/1-lights-and-horn.json` |
| `act` | 14 | `examples/programs/arm/3-slow-near-the-hand.json`, `examples/programs/railway/1-lights-and-horn.json` |
| `repeat` | 17 | `examples/programs/arm/2-pick-and-place.json`, `examples/programs/lights/1-good-night.json` |
| `wait.until` | 8 | `examples/programs/arm/2-pick-and-place.json`, `examples/programs/railway/2-remote-control.json` |
| `position.set` | 6 | `examples/programs/arm/2-pick-and-place.json`, `examples/programs/train/2-red-means-stop.json` |
| `stop.all` | 2 | `examples/programs/lights/2-button-lights.json`, `vectors/level2/14-stop-all.json` |
| `if` | 4 | `examples/programs/train/3-three-laps.json`, `vectors/level3/01-if-else.json` |
| `var.set` | 4 | `examples/programs/train/3-three-laps.json`, `vectors/level3/02-variables.json` |
| `var.change` | 4 | `examples/programs/train/3-three-laps.json`, `vectors/level3/02-variables.json` |
| `send` | 5 | `examples/programs/train/3-three-laps.json`, `vectors/level3/04-message.json` |

**Values**

| Element | Files | For example |
|---|---|---|
| `speed: symbol` | 36 | `examples/programs/railway/1-lights-and-horn.json`, `examples/programs/railway/2-remote-control.json` |
| `speed: number` | 2 | `vectors/level2/17-numbers.json`, `vectors/level2/18-number-limits.json` |
| `speed: expression` | 5 | `examples/programs/arm/3-slow-near-the-hand.json`, `vectors/level3/03-variables-reset.json` |
| `duration: symbol` | 47 | `examples/programs/arm/2-pick-and-place.json`, `examples/programs/arm/3-slow-near-the-hand.json` |
| `duration: number` | 8 | `examples/programs/arm/3-slow-near-the-hand.json`, `examples/programs/lights/2-button-lights.json` |
| `duration: expression` | 1 | `vectors/level3/17-calculated-wait.json` |
| `brightness: symbol` | 8 | `examples/programs/lights/1-good-night.json`, `examples/programs/lights/2-button-lights.json` |
| `brightness: number` | 1 | `vectors/level2/18-number-limits.json` |
| `brightness: expression` | 1 | `vectors/level3/18-calculated-values.json` |
| `position: symbol` | 4 | `examples/programs/arm/2-pick-and-place.json`, `examples/programs/train/2-red-means-stop.json` |
| `position: number` | 1 | `vectors/level2/17-numbers.json` |
| `position: expression` | 1 | `vectors/level3/18-calculated-values.json` |
| `count: number` | 7 | `examples/programs/lights/1-good-night.json`, `examples/programs/lights/2-button-lights.json` |
| `count: forever` | 9 | `examples/programs/arm/2-pick-and-place.json`, `examples/programs/lights/1-rainbow.json` |
| `count: expression` | 1 | `vectors/level3/16-calculated-count.json` |
| `color: name` | 30 | `examples/programs/lights/1-rainbow.json`, `examples/programs/lights/2-button-lights.json` |

**Expressions**

| Element | Files | For example |
|---|---|---|
| `val` | 3 | `examples/programs/arm/3-slow-near-the-hand.json`, `vectors/level3/01-if-else.json` |
| `var` | 5 | `examples/programs/train/3-three-laps.json`, `vectors/level3/02-variables.json` |
| `is color` | 1 | `vectors/level3/14-sensor-state.json` |
| `is near` | 1 | `vectors/level3/14-sensor-state.json` |
| `is far` | 1 | `vectors/level3/14-sensor-state.json` |
| `fn add` | 2 | `vectors/level3/12-arithmetic.json`, `vectors/level3/18-calculated-values.json` |
| `fn sub` | 4 | `vectors/level3/12-arithmetic.json`, `vectors/level3/16-calculated-count.json` |
| `fn mul` | 3 | `vectors/level3/12-arithmetic.json`, `vectors/level3/13-comparisons.json` |
| `fn div` | 4 | `examples/programs/arm/3-slow-near-the-hand.json`, `vectors/level3/12-arithmetic.json` |
| `fn eq` | 2 | `vectors/level3/02-variables.json`, `vectors/level3/13-comparisons.json` |
| `fn ne` | 1 | `vectors/level3/13-comparisons.json` |
| `fn lt` | 2 | `vectors/level3/01-if-else.json`, `vectors/level3/13-comparisons.json` |
| `fn le` | 1 | `vectors/level3/13-comparisons.json` |
| `fn gt` | 1 | `vectors/level3/13-comparisons.json` |
| `fn ge` | 2 | `examples/programs/train/3-three-laps.json`, `vectors/level3/13-comparisons.json` |
| `fn and` | 1 | `vectors/level3/13-comparisons.json` |
| `fn or` | 1 | `vectors/level3/13-comparisons.json` |
| `fn not` | 1 | `vectors/level3/13-comparisons.json` |

**Options**

| Element | Files | For example |
|---|---|---|
| `dir fwd` | 2 | `examples/programs/train/1-there-and-back.json`, `vectors/level1/11-direction-and-maximum.json` |
| `dir rev` | 7 | `examples/programs/train/1-there-and-back.json`, `vectors/level1/11-direction-and-maximum.json` |
| `mode restart` | 1 | `vectors/level3/11-mode-restart.json` |
| `mode ignore` | 2 | `examples/programs/arm/3-slow-near-the-hand.json`, `vectors/level3/08-mode-ignore.json` |
| `mode queue` | 2 | `vectors/level3/09-mode-queue.json`, `vectors/level3/10-mode-queue-limit.json` |
| `dev missing` | 3 | `vectors/level1/09-missing-dev.json`, `vectors/level1/20-unknown-type-field.json` |
| `until color` | 2 | `vectors/level2/10-until-color.json`, `vectors/level2/26-hold-not-across-rules.json` |
| `until near` | 2 | `examples/programs/arm/2-pick-and-place.json`, `vectors/level2/11-until-near-already.json` |
| `until far` | 1 | `vectors/level2/11-until-near-already.json` |
| `until button` | 2 | `examples/programs/railway/2-remote-control.json`, `vectors/level2/21-until-button.json` |
| `until event` | 1 | `vectors/level2/19-missing-dev-everywhere.json` |
| `until message` | 1 | `vectors/level3/19-until-message.json` |
| `parameter speed` | 3 | `examples/programs/arm/3-slow-near-the-hand.json`, `vectors/level2/25-action-parameters.json` |
| `parameter time` | 1 | `vectors/level1/14-custom-action.json` |
| `parameter color` | 2 | `examples/programs/railway/1-lights-and-horn.json`, `vectors/level1/14-custom-action.json` |
| `parameter position` | 3 | `examples/programs/arm/3-slow-near-the-hand.json`, `vectors/level2/25-action-parameters.json` |
| `parameter count` | 3 | `examples/programs/arm/3-slow-near-the-hand.json`, `vectors/level2/25-action-parameters.json` |

<!-- coverage:end -->
