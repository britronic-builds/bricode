# Status

| Package | State | Delivered | Open |
|---|---|---|---|
| KB-01 | done | Schemas, example manifests and programs, invalid examples, test vectors for levels 1 to 3, `check-spec`, repository skeleton | The vectors of level 3 are not run by any engine yet (KB-03) |
| KB-02 | done | Engine for levels 1 and 2 (`src/`), vector runner (all vectors of levels 1 and 2, also with an overflowing clock), load tests with all examples from `spec/examples`, behaviour and allocation tests, example `BlinkStory` for ESP32 and Pico | Level 3 (its vectors and examples are skipped, KB-03) |
| KB-03 | open | | |
| KB-04 | done | Web skeleton (TypeScript, Vite), `core` with generated types and rules, `WebSocketRuntime`, `FakeRuntime`, `RecordedRuntime`, base icon set, example icon set for a train, level 0, parent area, development page | Tested with Chromium only |
| KB-05 | open | | |
| KB-06 | done | Picture chain: shelf from the manifest, tapping and dragging, repeating, trying out, start, lit tile, six places stored on the device (K53), recording of what was driven by hand (K59), clearing a whole chain and bringing it back (K61), sounds in the driving bar (K62), arrangement that fits the screen (K63), view with stacks for what happens at the same time (K64) | Tested with Chromium only |
| KB-07 | done | Level 2: rows with triggers from the manifest, waiting for a trigger, positions, stop as a tile, places shared with level 1 (K65 to K67), view with stacks (K68) | Repeat bracket and keypad for numbers (KB-10); tested with Chromium only |
| KB-08 | open | | |
| KB-09 | open | | |
| KB-10 | open | | |

Nothing in this repository was tested with children. Tests on real devices happen in the
embedding projects and are reported there.

## Size of the engine

Measured with `BlinkStory` for `esp32dev` (`espressif32@9.0.0`, figures from PlatformIO).
`Minimal` only prints the version and serves as the comparison.

| Example | Flash | RAM (static) |
|---|---|---|
| `Minimal` | 284 517 bytes | 23 208 bytes |
| `BlinkStory` | 318 465 bytes | 24 400 bytes |
| Difference | 33 948 bytes | 1 192 bytes |

Of the RAM, 1024 bytes are the memory area of the example and 144 bytes the `Engine`
object. Need inside the memory area and, for a short time, on the heap, measured in a
32-bit build on the PC:

| Manifest and program | Manifest | Program | Heap while loading, at most |
|---|---|---|---|
| `BlinkStory` | 227 bytes | 117 bytes | 1.6 kB |
| `train` with `2-red-means-stop` | 695 bytes | 161 bytes | 4.0 kB |
| `train` with 256 steps in 16 rules | 695 bytes | 2369 bytes | 15.9 kB |

## Building the web package

`cd web && npm ci && npm run build` writes to `web/dist/`, about 65 kB gzip in total
(`npm run size` lists the files). The whole folder belongs onto the device:

- `index.html` connects to `ws://<host>/ws` without asking and shows the chosen level.
- All paths are relative, nothing comes from foreign servers.
- `iconsets/example-train/` is included (4 kB); delete the folder if it is not needed.
- The development page `dev.html` is not included (`npm run dev`).

## Observations

Sessions note here what they notice outside their work package.

### For KB-03 (engine, level 3 and runtime API)

- Level 3 is only recognised in `src/bricode/program.cpp` (`kLevel3Ops`, `need(3, …)`).
  `pathOf()` in `engine.cpp` knows no branches yet; `StepPath` already has room for them.
  The tests skip level 3 by `kMaxLevel`; three invalid examples are listed in `isLevel3()`
  in `test/test_load`.
- `program.put` has to validate without stopping the running program. The first pass of
  `Engine::load()` does exactly that; only a public function for it is missing.
- `load()` and `setManifest()` need an estimated 4–5 kB of stack for deeply nested
  documents (added up from `-fstack-usage`, not measured on a device). The `loopTask` of
  Arduino-ESP32 has 8 kB; avoid deep call chains in front of them.
- The editor sends `stop` with an `id` and expects `ok` (K42). If the answer is missing
  for 5 s, it reconnects and sends the stop again. It also disconnects when `hello` and
  `manifest` have not arrived 5 s after connecting.
- After connecting, the device sends no device values (`state`) according to the runtime
  API. The editor therefore does not know what is running until something changes.
  Proposal: send all known values after `manifest` (a change of the contract).
- The vectors 12, 13 and 18 of level 3 were converted to the minimum time (K57), but like
  all vectors of level 3 they are not run by any engine yet.
- Not in the draft and therefore not built: a random number as an expression, measured
  values of sensors other than `distance-sensor` (for example temperature), releasing a
  button.

### For KB-05 (simulator)

- A simulator inherits from `BaseRuntime` and only exchanges messages. `FakeRuntime` runs
  no programs and rejects symbolic values in `settings.set`. On the development page a
  chain therefore does not really run.
- For actions with `until` the simulator needs a button that reports the event, otherwise
  the chain stops there.

### For KB-10 (level 2, second part)

- A program with a repeat around a part of a row, or with elements of level 3, is left
  untouched in its place; the place is then locked on levels 1 and 2.
- A row that does everything at once (button, then horn) is not part of any run state, so
  its tiles do not light up. Only the flash of the trigger shows that it was started, if the
  device reports the button.
- A remote control with six buttons needs up to five taps to get to the last one.

### Editor and contracts

- Only waiting steps are part of the run state. A motor tile lights up only because the
  editor shows the way between two paths itself.
- In a loop with a single hourglass the path stays the same, and the engine reports `run`
  only once. The other tiles therefore flash only in the first round.
- An own action with a parameter `count` always makes a program of level 2, because there
  is no symbol for counts. The shelf of level 1 does not show it, even if the manifest
  says `level` 1 (`twinkle` in the lights example).
- If a second tablet starts another program, the wrong tile can light up briefly on the
  first one: `run` names no program that was started with `data` only.
- An action with `until` waits without a time limit. If nobody taps, only stop helps. A
  limit would be the device's business; it would then report the event.
- With two tablets, the one that saves last wins.
- Only what happens on this tablet is recorded (K59), not driving with a remote control
  or on the device. For that the reported values (`state`) would have to be the source.
- Every pause ends with the first `tick` after it. Over a long recording this can add up
  to some tenths of a second.
- Stored programs have a name only, no picture. Choosing a program needs an idea for
  children who cannot read (for example its first tiles).
- The icon set `robot` of the arm manifest does not exist. The three axes therefore show
  the same general picture with one to three dots.
- The stacks (K64) show the first round of a chain. From the second round on, a command at the
  end of the row can hold back the first one for the minimum time.
- Whether the lines at the speed slider are gone on a Fire tablet (K70) has to be tried there.
- Home screen and full screen (K56) were checked with Chromium on a PC only.
- The browser test "one tap to driving by hand, one tap back" (`swap.spec.ts`) and "an
  action that waits for the child counts as waiting" (`level1.spec.ts`) fail now and then.
  The cause was not investigated.

### To be settled with children

- Do they understand the signs on the colours, the door for "open/closed", and that round
  displays (sensors) are not buttons?
- Do they find the bin, and does it bother them that the motor starts briefly while
  building?
- Do they understand that every die has a chain of its own?
- Is the minimum time of 0.5 s long enough to see a short start? The value is in the
  manifest; the engine does not have to change for it.
