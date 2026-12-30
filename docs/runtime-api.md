# Runtime API (v1)

Messages between editor and device. The transport belongs to the embedding project; a
WebSocket with JSON text messages is usual. The simulator speaks the same messages
without a network. Machine-readable: `spec/api.schema.json`; a complete session is in
`spec/examples/api/session.json`.

The API covers only what BriCode needs: manifest, programs, execution, direct
switching. Pairing, Wi-Fi, update and diagnostics are the project's business.

## Form

Every message: `{"t": "<type>", ...}`. The editor can give every request an `"id"` (whole
number from 0). Every request with an `id` is followed by exactly one answer with the
same `id`: the requested data, `ok` or `error`. `id` is required for all `program.*` and
`settings.*` requests except `program.run` and `program.stop`.

`program` is the identifier of a stored program (1–32 characters from `A–Z a–z 0–9 _ -`),
`data` the program itself.

Device → editor:

| `t` | Content |
|---|---|
| `hello` | `v` (major version of the API), `engine` (version), `limits`: `bytes`, `rules`, `steps`, `depth`, `variables` |
| `manifest` | `manifest`: the device manifest, complete; again after every change |
| `state` | change of a device value: `dev`, `key`, `value` |
| `run` | run state: `state`, `program`, `rules`, `failed` (see below) |
| `programs` | `programs`: list of stored programs (`program`, `name`, `level`); to everyone after every change |
| `program` | answer to `program.get`: `program`, `data` |
| `settings` | answer to `settings.get`, to everyone after every change: `settings` |
| `ok` | confirmation; after `program.put` with the identifier `program` |
| `error` | `code`, `msg` and for programs the place `at` |

Editor → device:

| `t` | Content |
|---|---|
| `do` | run one action at once, same form as a step: `{"t":"do","op":"motor.run","dev":"train1","speed":"slow"}` |
| `stop` | halt everything: end the program, actuators into the safe state |
| `program.put` | validate and store `data`, under `program` or, if it is missing, under a new identifier |
| `program.get` / `program.delete` / `program.list` | management |
| `program.run` | start `program` (stored) or `data` (without storing), exactly one of the two |
| `program.stop` | end the running program, same effect as `stop` |
| `settings.get` / `settings.set` | read the settings / change the ones named |

`do` allows actions only: `motor.*`, `light.set`, `rgb.set`, `sound.play`,
`position.set`, `act` and `stop.all`, with symbols or numbers, without expressions. A
running program keeps running meanwhile.

`settings` contains `level` (chosen level), `lang` (`de`, `en`), `durations` and
`devices`: per role `speeds`, `max`, `levels`, `positions`, `near`, `far` in the form of
the manifest. A change of symbolic values is followed by a new `manifest`.

Own messages of a project carry the prefix `x.<project.id>.` (for example
`x.trains.pair`). Editor and engine pass them through unchanged and ignore unknown ones.

## Device values (`state`)

| `key` | `value` |
|---|---|
| `online` | `true` / `false` |
| `motor`, `light` | percent |
| `rgb` | colour name, or `none` while the light shows several colours at once (for example during an own action "rainbow") |
| `position` | value within the range of the device |
| `color` | recognised colour or `none` |
| `button` | name of the button that is pressed right now |
| name of a measured value | number in the unit from the manifest |

## Run state (`run`)

```json
{
  "t": "run",
  "state": "running",
  "program": "p1",
  "rules": [
    { "rule": 0, "path": [2, 1] },
    { "rule": 3, "path": [1, 0, 2] }
  ],
  "failed": [{ "dev": "train1", "rule": 0, "path": [0] }]
}
```

- `state` is `running` or `stopped`. `program` is missing when nothing runs or the
  program is not stored.
- `rules` names every running rule in the order of the program with the step it is at
  right now. Rules that wait for their trigger are missing.
- **Path:** list of indexes starting at `do` of the rule. For `repeat` the index in the
  inner `do` follows. For `if` the branch follows first (0 = `then`, 1 = `else`), then
  the index in it. In the example rule 0 is at the second step of the `repeat` in third
  place; rule 3 is at the third step of `then` of the `if` in second place. If a `repeat`
  waits for its next round, it is the active step itself.
- Only steps that take time are active. The editor can let steps in between (motor on)
  light up briefly when the path moves past them. If a rule only waits for a
  [minimum time](program-format.md#rules-of-execution), the action run last is the active
  step.
- `failed` names the last failed action per device, in the order of the manifest. The
  entry disappears as soon as an action on this device succeeds or a program starts. If
  the action came from the stop button, `rule` and `path` are missing. A failed `do` is
  not listed here but answered with `error`.

## Error codes

`error` carries a fixed name; `msg` is English and for adults only. `at` names the place:
`rule`, `path` as above, `field` (field of the step, the rule or the program). The engine
returns the same codes when loading, for manifests with `device` (index) instead of
`rule`.

| Code | Meaning |
|---|---|
| `bad-json` | not valid JSON |
| `bad-message` | unknown message type or incomplete message |
| `bad-version` | major version `v` not supported |
| `bad-field` | field is missing or has the wrong form |
| `too-large` | the program has too many bytes or does not fit into the memory |
| `too-many-rules`, `too-many-steps`, `too-many-variables`, `too-deep` | limit exceeded |
| `unknown-op`, `unknown-trigger` | step or trigger does not exist in the format |
| `unknown-role` | role is missing in the manifest |
| `ambiguous-role` | `dev` is missing and several devices fit |
| `missing-capability` | the device does not have the capability, or none has it |
| `unknown-value` | symbol, colour, position, button, sound, action … is not on offer |
| `out-of-range` | number outside the range, or the motor cannot run backwards |
| `duplicate-name` | name twice in the manifest |
| `unsupported-level` | the program needs a higher level than the device runs |
| `busy` | not possible right now, try again later |
| `not-found` | no program with this identifier |
| `storage-full` | no room to store |
| `failed` | action failed on the device |

Own codes of a project begin with `x.`.

## Rules

- After connecting the device sends `hello`, `manifest`, `programs`, `run`.
- Several editors at the same time are allowed; all receive the same state messages.
- `stop` has priority over everything and needs no `id`.
- `state` is limited: at most 10 messages per second and value.
- `run` comes with every change, at most 20 times per second; the last state always
  arrives.
- `stop` and `program.stop` also succeed when nothing is running.
- Storing or deleting does not change a running program.
- The device answers unknown messages with an `id` with `bad-message`; without an `id`
  it ignores them.
- The API version is in `hello`. If the major version differs, the editor shows a
  picture "please fetch an adult" instead of misbehaving; the parent area names the
  reason.

## For the embedding project

The engine supplies a building block that accepts and produces messages of this API as
text (`ApiSession`). The project connects it to its transport and provides a program
store (interface `ProgramStore`: list, read, write, delete). Who has no store lets
programs run in working memory only.
