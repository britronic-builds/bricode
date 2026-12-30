# Program format (v1)

Contract between editor and engine. This document describes the meaning;
machine-readable are `spec/program.schema.json`, the examples in `spec/examples/` and the
test vectors in `spec/vectors/`. What a schema cannot express is a rule in
[`spec/README.md`](../spec/README.md).

## Basic idea

A program is a list of **rules**. Every rule has a **trigger** (`when`) and a **sequence
of steps** (`do`). Rules run independently of each other.

```json
{
  "v": 1,
  "name": "Red means stop",
  "level": 2,
  "rules": [
    {
      "when": { "type": "start" },
      "do": [{ "op": "motor.run", "dev": "train1", "speed": "slow" }]
    },
    {
      "when": { "type": "color", "dev": "sensor1", "color": "red" },
      "do": [
        { "op": "rgb.set", "dev": "lamp1", "color": "red" },
        { "op": "motor.stop", "dev": "train1" },
        { "op": "wait", "time": "long" },
        { "op": "motor.run", "dev": "train1", "speed": "slow" }
      ]
    }
  ]
}
```

| Field | Content |
|---|---|
| `v` | major version of the format, here `1`. Required |
| `name` | display name, 1–40 characters. Optional: children who do not write give none |
| `level` | lowest level that can edit the program completely (1–3). Optional |
| `rules` | rules, 16 at most. An empty list and rules without steps are valid |

Technical names (roles, colours, positions, buttons, sounds, own actions …) consist of
lower-case letters, digits and `-`, begin with a letter and are at most 24 characters
long. Variables and messages are typed by a person; they may be any text of 1–24
characters.

### Calculating `level`

The editor calculates `level` when saving, the engine ignores the field. It is the
highest of:

- the level of every trigger and step (tables below; for `act` and `event` the level from
  the manifest),
- **2** if the program has more than one rule,
- **2** for every number as a speed, duration, brightness, position or parameter,
- **2** for every `repeat` that is not the repeat arrow of level 1. The arrow is a
  `repeat` as the only step of the rule with `count` 2–6 or `"forever"`,
- **3** for every expression and for `mode` `ignore` or `queue`,
- otherwise **1**.

## Reference to devices

`dev` is the **role** of a device from the manifest (`train1`, `lamp1`), not a hardware
address. The mapping from role to real device belongs to the embedding project. This
keeps a program valid when hardware is exchanged. If `dev` is missing, the only device
with a fitting capability applies; if there are several, the engine rejects the program.

For `act` and `event` not only the capability `custom` counts but also the name: the only
device that has an action or an event of this name applies.

## Values: symbol, number or expression

Every amount is a symbol (children's levels), a number (from level 2) or an expression
(level 3). The engine resolves symbols through the manifest; they can be set per device.

| Quantity | Symbols | Number |
|---|---|---|
| Speed | `slow`, `medium`, `fast` | −100…100 (%), whole |
| Duration | `short`, `medium`, `long` | 0.1…3600 seconds, one decimal place |
| Count | `forever` | 1…99, whole |
| Colour | names from the colour list of the device | – |
| Brightness | `off`, `dim`, `bright` | 0…100 (%), whole |
| Position | names from the position list of the device (for example `left`, `mid`, `right`) | whole, within the range of the device |

- Which percentages and seconds stand behind the symbols and which default applies is
  described in the [device manifest](device-manifest.md). If a device does not offer a
  symbol, the engine rejects the program.
- `dir: "rev"` reverses the sign of the speed, also for a negative number. If the motor
  cannot run backwards, a negative result is an error when loading.
- A speed above `max` of the motor is limited to `max`, not rejected.
- The engine rounds durations with more decimal places to tenths of a second.
- The engine calculates expressions at run time, rounds half away from zero to the
  precision of the quantity and limits the result to the allowed range. A calculated
  duration ≤ 0 does not wait, a calculated count ≤ 0 skips the steps.

Basic colours that every device with a colour capability should understand: `red`,
`orange`, `yellow`, `green`, `blue`, `purple`, `white`, `off`. The manifest names further
colours. `none` is reserved (the sensor recognises no colour).

## Triggers (`when.type`)

| Type | Parameters | Capability | Level |
|---|---|---|---|
| `start` | – | – | 1 |
| `color` | `dev`, `color` | `color-sensor` | 2 |
| `near` / `far` | `dev` | `distance-sensor` | 2 |
| `button` | `dev`, `button` (name from the manifest) | `buttons` | 2 |
| `event` | `dev`, `name` (own event from the manifest) | own | 2 |
| `timer` | `every` (duration) | – | 3 |
| `message` | `name` | – | 3 |

A trigger is a **change**, not a state:

- `color`: the sensor sees the colour anew. If it reports the same colour again, nothing
  happens; after another colour or `none` it triggers again.
- `near` / `far`: the measured value `distance` crosses the threshold from the manifest.
  `near` applies up to and including the threshold `near`, `far` above the threshold
  `far`. In between the previous state stays (before the first measurement: far).
- What a sensor already sees before the start does not trigger. The first report of a
  sensor counts as a change.
- `button` and `event` trigger with every report. Buttons report only the press.
- `timer` triggers after every interval, the first time after one interval. `every` is a
  symbol or a number, not an expression.

## Steps (`op`)

| Op | Parameters | Capability | Level |
|---|---|---|---|
| `motor.run` | `dev`, `speed`, optional `dir` (`fwd`/`rev`) | `motor` | 1 |
| `motor.stop` | `dev` | `motor` | 1 |
| `wait` | `time` | – | 1 |
| `light.set` | `dev`, `level` | `light` | 1 |
| `rgb.set` | `dev`, `color` | `rgb` | 1 |
| `sound.play` | `dev`, `sound` (name from the manifest) | `sound` | 1 |
| `act` | `dev`, `name`, `args` (own action from the manifest) | own | 1 or higher, according to the manifest |
| `repeat` | `count`, `do: [...]` | – | 1 (whole row), 2 (part) |
| `wait.until` | `until`: condition like a trigger, without `start` and `timer` | – | 2 |
| `position.set` | `dev`, `pos` | `position` | 2 |
| `stop.all` | – (like the stop button) | – | 2 |
| `if` | `cond` (expression), `then: [...]`, optional `else: [...]` | – | 3 |
| `var.set` / `var.change` | `name`, `value` | – | 3 |
| `send` | `name` (triggers `message` rules) | – | 3 |

- `args` contains one value per parameter of the action:
  `{"color": "red", "time": "short"}`. All parameters from the manifest are required;
  without parameters `args` is omitted.
- If an own action has `until` in the manifest, the rule waits after triggering it until
  the device reports this event. Earlier reports do not count. If the action fails, the
  rule continues at once. In the run state it is the active step for that long. `until`
  does not change `level`, and a `do` of the runtime API does not wait.
- `wait.until` waits for the **next** change. A colour that the sensor already sees does
  not count – otherwise a train standing on the colour mark would never get away from
  it. For `near` and `far`, however, the state counts: if it is already so, the rule
  continues at once.
- `sound.play` and `position.set` do not wait until the sound has ended or the position
  is reached.
- `var.change` adds `value`. Variables belong to the whole program and are 0 at every
  start.

### Expressions (level 3)

An expression is a number or an object with exactly one of these fields:

| Field | Meaning | Example |
|---|---|---|
| `val` | measured value of a device, name and unit from the manifest. Before the first measurement: the largest value of the range | `{"val":"distance","dev":"sensor1"}` |
| `var` | variable; never set: 0 | `{"var":"laps"}` |
| `is` | state of a sensor now (`color` with `color`, `near`, `far`), 1 or 0 | `{"is":"color","dev":"sensor1","color":"red"}` |
| `fn` | function with `a` and `b`, for `not` only `a` | `{"fn":"gt","a":{"val":"distance"},"b":10}` |

Functions: `add`, `sub`, `mul`, `div` (by 0 gives 0); `eq`, `ne`, `lt`, `le`, `gt`, `ge`;
`and`, `or`, `not`. Comparisons and logic give 1 or 0; everything except 0 counts as
true. Calculation uses single-precision floating-point numbers.

Expressions are allowed in `cond`, in `value` of `var.set`/`var.change` and wherever a
step accepts a number.

The list of capabilities and ops is the **core**. A project does not extend it with new
ops but with own actions (`act`) and events (`event`) that it describes in the manifest.
This keeps every program readable for every engine.

## Rules of execution

**Start and end**

- At the start all `start` rules begin in parallel, in the order of the program. Starting
  again during the run works like stop and start.
- The program ends when no rule is running any more and no rule can be triggered any
  more, that is, none with `color`, `near`, `far`, `button`, `event` or `timer` exists.
  `message` rules alone do not keep it alive, because nobody can send any more.
- At the end of the program everything stays as it is: a motor keeps running until
  someone presses stop.
- **Stop** ends all rules and brings every actuator of the manifest into its safe state,
  even if the program did not use it or none is running at all. Order: devices as in the
  manifest, per device motor, sound, position. `stop.all` does the same; steps behind it
  do not run any more.

**Rules**

- If the trigger of a rule fires again while the rule is running, it **restarts** at its
  first step (`"mode": "restart"`, the default). Selectable from level 3: `"ignore"`
  discards the trigger, `"queue"` catches up on it, 8 per rule at most, further ones are
  dropped.
- An actuator belongs to the step that wrote to it last; there are no locks.
- `send` delivers the message at the same point in time, but only once the running rules
  have arrived at a step that waits.
- If the host reports that an action failed (device not reachable), the rule continues;
  the engine reports it in the run state. Children's programs do not abort.

**Time**

- Only `wait`, `wait.until`, repetitions, own actions with `until` and the minimum time
  (next section) take time. The engine runs all other steps up to that point at once.
- A waiting time ends with the first `tick` whose time reaches it; the next one counts
  from this `tick`. `timer` keeps its grid; missed triggers are dropped.
- **No endless loop without time:** the rounds of a `repeat` begin at least 100 ms after
  each other; there is no pause after the last one. Likewise the same rule begins at most
  every 100 ms through messages; earlier messages are held back until then and count
  together as one.
- Order within a `tick`: (1) after the start the `start` rules, (2) reported events in
  the order of their reports, each completely before the next one, (3) times that have
  run out, (4) messages sent on the way. If something concerns several rules, the order
  in the program applies. If a trigger coincides with the end of a waiting time of the
  same rule, the trigger therefore wins.

**Minimum time**

Two commands for the same property of a device replace each other. So that the first one
does not go unnoticed, it stays at least as long as `hold` in the
[manifest](device-manifest.md) says (default 0.5 s); the rule waits that long before the
second one.

- Properties are the motor (`motor.run`, `motor.stop`), `light`, `rgb`, `sound` and
  `position`, per device. An own action names its property with `changes`; without it the
  own actions of a device share one property.
- Commands for different properties or devices do not wait for each other: "forward,
  red" takes effect at the same time, even if "stop" later has to wait for "forward". The
  order of the steps is always kept.
- If the program itself lets time pass (`wait`, `wait.until`, own action with `until`),
  only that counts: afterwards no earlier command has to stay any longer. A shorter pause
  is therefore possible, and the rule reacts to a sensor at once. The 100 ms between
  rounds do not count for this; the minimum time applies across the rounds of a `repeat`.
- Before an own action with `until`, every earlier command of the rule gets its minimum
  time, because that action interrupts everything.
- At the end of a rule only the minimum time of own actions counts, because the device
  may end them together with the program. Everything else stays as it is anyway.
- The minimum time applies within one run of a rule. Other rules, a restart of the rule,
  `stop.all`, stop and direct actions (`do`) take effect at once.
- A failed action has no minimum time.
- While the rule waits for this reason, the action run last is the active step in the run
  state.

**Loading**

- Unknown `op`/`type`, unknown role, missing capability, unsuitable value: the engine
  rejects the program when loading and names error code and place
  ([runtime API](runtime-api.md)). Unknown additional fields are ignored (forward
  compatibility).
- If the program needs a higher level than `maxLevel` in the manifest, the engine rejects
  it with `unsupported-level`.

## Limits

| Limit | Maximum | How it is counted |
|---|---|---|
| Program size | 16384 bytes | JSON text in UTF-8, as transmitted |
| Rules | 16 | |
| Steps | 256 | all, also the inner ones and `repeat`/`if` themselves |
| Nesting | 8 | steps directly in a rule are on level 1; every `repeat`/`if` counts one more. The same limit applies to expressions, one level per object |
| Variables | 32 | different names in the program |

These are the maximum values of the format. A small device may offer less; it names its
limits in `hello`, and the editor keeps to them.
