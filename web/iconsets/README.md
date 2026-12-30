# Icon sets

A directory with SVG files and an `index.json`:

```json
{
  "v": 1,
  "icons": {
    "gate": { "file": "gate.svg", "de": "Schranke", "en": "gate" }
  }
}
```

`de` and `en` are read aloud. The names follow the pattern of `icon` in the manifest. The
manifest names the project's set in `project.iconset`; `base/` is always there as well. A
picture is searched in the project's set, then in `base/`; if neither has it, the editor uses
the picture of the capability or draws one. `example-train/` belongs to
`spec/examples/manifests/train.json`.

## Names the editor looks for

A project's set can replace any of them. `light-blink` is there for custom actions: name it as
`icon` in the manifest.

| For                                                 | Names                                                                                                                                                                                             |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Devices, sounds, buttons, custom actions and events | `icon` from the manifest, else `sound-<name>`, `button-<name>`, `custom-<name>`                                                                                                                   |
| Capabilities                                        | `motor`, `light`, `rgb`, `sound`, `position`, `color-sensor`, `distance-sensor`, `buttons`, `custom`                                                                                              |
| Steps                                               | the op with `-` instead of `.` (`wait-until`, `var-set`); `motor-fwd`, `motor-rev`, `motor-stop`; `stop` for `stop.all`; the capability for the other actions                                     |
| Triggers                                            | `when-<type>`                                                                                                                                                                                     |
| Values                                              | `speed-<symbol>`, `time-<symbol>`, `light-<symbol>`, `color-<name>`, `color-none`, `position-<name>`, `count-1` to `count-6`, `count-forever`                                                     |
| Editor                                              | `stop`, `lock`, `level-0` to `level-3`, `connecting`, `offline`, `help-adult`, `bin`, `clear`, `undo`, `record`, `view-row`, `view-stacks` (always from `base/` for `stop` and `lock` in the bar) |

## Style

- `viewBox="0 0 64 64"`, recognisable at 64 px, below 2 kB, no text, nothing external.
- Outline `#263238`, 3 units, round; flat colours, no gradients.
- Two values never differ only in colour. Colours carry a sign: red heart, orange fish, yellow
  sun, green leaf, blue drop, purple grapes, white snowflake, off moon.
