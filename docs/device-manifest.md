# Device manifest (v1)

The manifest is the device's description of itself: what is there, what can it do, what
does it look like. The editor builds tiles and selectable values from it; the engine uses
it to validate programs and to resolve symbolic values. Machine-readable:
`spec/manifest.schema.json`, examples in `spec/examples/manifests/`.

The embedding project generates the manifest, usually at run time from its list of
devices. It may change (a device was paired, a module was plugged in); the device then
sends it again.

## Example

```json
{
  "v": 1,
  "project": { "id": "trains", "name": "Signal box", "iconset": "train" },
  "maxLevel": 3,
  "devices": [
    {
      "role": "train1",
      "name": "Red train",
      "icon": "train-red",
      "online": true,
      "caps": {
        "motor": { "reverse": true, "speeds": { "slow": 30, "medium": 60, "fast": 90 } },
        "sound": { "sounds": [{ "name": "horn", "icon": "sound-horn" }] }
      }
    },
    {
      "role": "lamp1",
      "name": "Signal",
      "icon": "signal",
      "online": true,
      "caps": {
        "rgb": { "colors": ["red", "green", "blue", "yellow", "white", "off"] }
      }
    },
    {
      "role": "sensor1",
      "name": "Colour sensor",
      "icon": "eye",
      "online": true,
      "caps": {
        "color-sensor": { "colors": ["red", "green", "blue", "yellow"] },
        "distance-sensor": {
          "values": { "distance": { "unit": "cm", "min": 0, "max": 10 } },
          "near": 4,
          "far": 6
        }
      }
    },
    {
      "role": "gate1",
      "name": "Barrier",
      "icon": "gate",
      "online": true,
      "caps": {
        "position": { "positions": { "open": 90, "closed": 0 }, "min": 0, "max": 180, "safe": "open" },
        "custom": {
          "actions": [
            {
              "name": "blink",
              "icon": "gate-blink",
              "level": 1,
              "params": [{ "name": "time", "type": "time" }]
            }
          ],
          "events": [{ "name": "passed", "icon": "gate-passed", "level": 2 }]
        }
      }
    }
  ],
  "durations": { "short": 1, "medium": 3, "long": 5 }
}
```

## Fields

| Field | Content |
|---|---|
| `v` | major version, here `1` |
| `project.id` | identifier of the project; prefix of its own messages in the runtime API |
| `project.iconset` | name of the project's icon set; the base icon set always applies in addition |
| `maxLevel` | highest level the device runs (0–3). From 2 on, level 1 can record, because recordings contain numbers |
| `devices` | devices, 32 at most. The order is the order in the editor and when stopping |
| `devices[].role` | role, unique; `dev` in the program refers to it. Stays the same when hardware is exchanged |
| `devices[].name` | display name, only for the parent area and reading aloud |
| `devices[].icon` | picture from the icon set; if it is missing, the picture of the first capability applies |
| `devices[].online` | whether the device can be reached right now (default yes); otherwise the editor shows the tile pale |
| `devices[].caps` | capabilities with their selectable values |
| `durations` | symbolic values for durations in seconds: `short`, `medium`, `long`, all three. If the field is missing: 1, 3, 5 |

Required are `v`, `project.id`, `maxLevel`, `devices` and per device `role` and `caps`.
Technical names have the same form as in the [program format](program-format.md).

## Capabilities of the core

| Capability | Parameters | Safe state on stop |
|---|---|---|
| `motor` | optional `reverse` (default no), `speeds` (symbol → percent), `max` (percent, default 100) | off |
| `light` | optional `levels` (symbol → percent) | stays |
| `rgb` | `colors` (list) | stays |
| `sound` | `sounds` (list of names with a picture) | silent |
| `position` | `positions` (name → value), `min`, `max`, optional `safe` (name) | `safe`, otherwise stays |
| `color-sensor` | `colors` (colours it can recognise, without `off` and `none`) | – |
| `distance-sensor` | `values` (measured values with `unit`, `min`, `max`; `distance` is required), `near`, optional `far` | – |
| `buttons` | `buttons` (list of names with a picture) | – |
| `custom` | optional `actions` and `events`, each with name, picture and level; actions with `params` | the project decides |

**Symbol tables.** `speeds` knows only `slow`, `medium`, `fast`; `levels` only `off`,
`dim`, `bright`. There are pictures for them. If the table is missing, the default
30/60/90 or 0/30/100 applies. A table that is present replaces the default completely: a
lamp that can only be on and off names `{"off": 0, "bright": 100}`, and the editor does
not offer `dim`.

**Minimum time.** `motor`, `light`, `rgb`, `sound`, `position` and every own action can
state with `hold` how many seconds a command stays at least before the next one for the
same property replaces it within a rule: 0 to 10, one decimal place, default 0.5; 0
switches it off. For `sound` the length of the sounds fits, otherwise one cuts off the
other. The rules for it are in the [program format](program-format.md).

**Near and far.** `near` and `far` are thresholds for the measured value `distance`, in
its unit: near up to and including `near`, far above `far`. If `far` is missing, `near`
applies. A gap between the two prevents flutter at the border.

**Measured values.** `val` in expressions refers to the names in `values`. Names that are
taken in `state` of the runtime API are not allowed: `online`, `motor`, `light`, `rgb`,
`position`, `color`, `button`.

**Own actions and events.** `level` is the lowest level that shows them; default 1 for
actions, 2 for events.

`until` turns an action into one that lasts: it names an event of the same device, and a
program waits at this action until the device reports it. This way even the picture chain
can wait for the child, for example until it taps a picture on the display. Without
`until` the program continues at once. Example: `spec/examples/manifests/station.json`.

`changes` names the capability whose state the action changes (`motor`, `light`, `rgb`,
`sound` or `position`). Blinking in a colour changes `rgb` and therefore takes turns with
the colours instead of starting at the same time as they do.

An action has at most 4 parameters, each with `name`, `type` and its selectable values:

| `type` | Further fields | The host receives |
|---|---|---|
| `speed` | optional `speeds`, `reverse` as for `motor` | percent |
| `time` | – (symbols from `durations`) | seconds |
| `color` | `colors` | the name |
| `position` | `positions`, `min`, `max` | the value |
| `count` | – (1–99, no `forever`) | the count |

Rules:

- The editor shows a tile only if at least one device has the capability.
- Selectable values always come from the manifest. The editor invents no colour and no
  speed that the device does not know.
- Parameters of own actions come only from the quantities of the program format. This
  way there is already a choice suitable for children for each of them.
- `until` names an event from `events` of the same device.
- Names are unique per list; positions and thresholds lie within the range of the device.
- The editor ignores unknown capabilities and fields.

## Settings

Symbolic values (how fast is "hare") are in the manifest and thereby the device's
business. If someone changes them in the parent area, the editor sends the change through
the runtime API; the project stores it and delivers a new manifest.
