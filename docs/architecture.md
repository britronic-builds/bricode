# Architecture

## Overview

```
   Tablet / browser                              Device (microcontroller)
 ┌───────────────────────────┐   runtime API    ┌────────────────────────────────┐
 │ web/  Editor              │◄───────────────► │ Project: transport (WebSocket…) │
 │   levels 0–3, parent area │   JSON messages  │ src/  Engine (interpreter)      │
 │   icon sets               │                  │ Project: adapters to motors,    │
 │ web/  Simulator           │                  │          lights, sensors        │
 │   engine as WebAssembly   │                  └────────────────────────────────┘
 └───────────────────────────┘
              ▲                                             ▲
              └──────────────── spec/ ──────────────────────┘
                 program format · device manifest · runtime API · test vectors
```

Principles:

1. **Programs run on the device**, not in the browser. The tablet is editor and display;
   the program keeps running when the tablet sleeps.
2. **One program format** for all levels.
3. **The device describes itself.** The editor knows no products. It reads the device
   manifest and builds tiles, pictures and selectable values from it.
4. **One engine, two targets.** The same C++ code runs on the microcontroller and, as
   WebAssembly, in the simulator. There is no second interpreter.
5. **Everything can be tested without hardware.** The engine as a host test, the editor
   against the simulator.
6. **Offline.** No CDN, no cloud. The editor comes from the device or runs as a file.

## The three contracts (`spec/`)

| Contract | Description | Machine-readable |
|---|---|---|
| Program format | [program-format.md](program-format.md) | `spec/program.schema.json` |
| Device manifest | [device-manifest.md](device-manifest.md) | `spec/manifest.schema.json` |
| Runtime API | [runtime-api.md](runtime-api.md) | `spec/api.schema.json` |

In addition `spec/examples/` (programs and manifests, also as documentation) and
`spec/vectors/` (test vectors: manifest + program + sequence of events → expected actions
with their times). The host tests of the engine and the tests of the editor run against
the same vectors.

Versioning: every contract carries a major version (`"v": 1`). Additional fields are
allowed and ignored; everything else is a new major version. The repository follows
Semantic Versioning; a tag applies to contracts, engine and editor together.

## Directory structure

The root is also the Arduino library (the Arduino Library Manager requires
`library.properties` in the root). `library.json` excludes `web/`, `docs/`, `tools/` and
`test/` from the package.

```
library.properties, library.json, keywords.txt
platformio.ini        env native (host tests); example builds for ESP32 and Pico in CI
src/
  BriCode.h           public entry point
  bricode/              engine: load a program, run rules, resolve values
examples/             Arduino examples without special hardware (LED, button, servo)
test/                 Unity tests, runner for spec/vectors
spec/
  program.schema.json, manifest.schema.json, api.schema.json
  README.md             rules that are checked, format of the test vectors, coverage
  examples/             manifests/, programs/<manifest>/, api/, invalid/
  vectors/              vector.schema.json, level1/, level2/, level3/
tools/check-spec/     checks spec/ and the examples in docs/ (Node)
tools/check-no-arduino.sh  checks that src/bricode uses no Arduino header
web/
  index.html            editor as the device serves it (WebSocket)
  dev.html, src/dev/    start page for development, not part of the built package
  src/index.ts          public entry point: mountEditor, transports, types
  src/core/             model, validation against the schemas; generated/ built from spec/
  src/runtime/          runtime client and transports: WebSocket, fake for tests,
                        simulator (WebAssembly engine)
  src/ui/               pictures, reading aloud, DOM helpers
  src/levels/           levels 0–3
  src/parent/           parent area
  iconsets/base/        base icon set (SVG) with texts for reading aloud
  iconsets/example-train/  example of a project's icon set
  tools/                generating types and validators, size of the package
  sim/                  simulator surface: shows the devices from the manifest
  tests/                Vitest, Playwright
docs/                 concepts, contracts in prose, decisions
```

## Engine (`src/`)

Pure C++17 without any Arduino dependency. The only third-party library is ArduinoJson
(used only while a program or a manifest is loaded).

```cpp
namespace bricode {

// Supplied by the embedding project.
class Host {
 public:
  virtual bool perform(const Action& action) = 0;   // motor on, light red, own action …
  virtual void onRunState(const RunState& state);   // active steps, for the display
};

class Engine {
 public:
  Engine(Host& host, void* memory, size_t size);    // fixed memory, provided by the project
  LoadResult setManifest(const char* json, size_t length);
  LoadResult load(const char* json, size_t length); // validates, reports code and place
  void start();
  void stop();                                      // end all rules, actuators safe
  void tick(uint32_t nowMs);                        // from the app loop, never blocks
  void notify(const Event& event);                  // sensor sees red, button pressed …
  ErrorCode perform(const Action& action);          // "try it right away" from the editor
  RunState runState() const;                        // run state, can be asked at any time
  size_t memoryUsed() const;                        // need of manifest and program
};

}  // namespace bricode
```

`Action` serves both directions: `Engine::perform()` also accepts symbols and a missing
`dev`, the host always receives resolved values. `LoadResult` names the code, the device
or rule, the path and the field like `at` in the [runtime API](runtime-api.md);
`errorName()` returns the name of the code. The API is described in
`src/bricode/engine.h` and `types.h`.

Rules for the engine:

- No `delay()`, no blocking. Time comes in through `tick(nowMs)`.
- No dynamic allocation after `load()`. If the memory is not enough, `load()` rejects the
  program with `too-large`. Only `setManifest()` and `load()` themselves take memory from
  the heap for a short time, for the JSON document (about 16 kB for 256 steps).
- Loading takes two passes: the first validates and measures, the second writes. A
  rejected program or manifest therefore changes nothing; a running program keeps
  running. An accepted program stops the running one, a new manifest discards it.
- All calls come from the same loop (not from interrupts or other tasks). Inside the
  host's `perform()` and `onRunState()`, `start()`, `stop()`, `notify()` and `perform()`
  are allowed; `load()` and `setManifest()` answer `busy` there.
- Between two `tick` calls the engine remembers 16 events. Further ones trigger nothing,
  but the sensor state stays correct.
- The engine knows capabilities (`motor`, `light` …) but no device classes. What an
  action does is decided by the host.
- The engine resolves symbolic values (`slow`, `long`) through the manifest; the host
  receives numbers.
- `stop()` is always possible and leaves all actuators in the safe state that the
  manifest names per capability.

## Editor and simulator (`web/`)

- TypeScript, Vite, no large framework. Levels 0–2 are components of their own; Blockly
  is loaded only for level 3.
- The editor speaks the runtime API only, through an interface `Runtime` with two
  implementations: **WebSocket** (real device) and **simulator** (engine as WebAssembly
  in the browser, devices as pictures that can be operated: the motor turns, the light
  shines, the sensor can be tapped).
- Delivery: built statically and compressed with gzip. Target size below 300 kB without
  Blockly, below 1.2 MB with Blockly. The simulator is a separate part and does not have
  to go onto the device.
- Icon sets are directories with SVG files and an index file. The manifest names the
  icon set of the project; the base icon set is always included. The base icon set is
  part of the JavaScript of the package, the project's set is loaded from the device
  (`iconsets/<name>/`).

## Embedding into a project

A project that uses BriCode supplies four things:

1. **Adapter:** a `Host` implementation that passes actions on to its own hardware and
   reports events with `notify()`.
2. **Manifest:** generated from its own list of devices, with pictures and selectable
   values.
3. **Transport:** the runtime API over a channel of its choice (usually WebSocket) and a
   store for programs.
4. **Optional:** an icon set of its own and extensions for the parent area (pairing,
   Wi-Fi, update). Its own messages carry the prefix `x.<project>.`.

The project includes the engine by a tag (`lib_deps`) and loads the built web package of
the same tag from the release files.

## Dependency rules

```
spec/   ◄── src/ (engine)        ◄── embedding project
spec/   ◄── web/src/core  ◄── web/src/runtime ◄── web/src/levels, parent, sim
            web/src/core  ◄── web/src/ui      ◄── web/src/levels, parent, sim
```

- `src/` does not know `web/` and vice versa; both know only `spec/`.
- Nothing in this repository knows an embedding project.
- `web/src/levels` never accesses a transport directly, only `Runtime`.
- `eslint` checks the rules inside `web/src`.
