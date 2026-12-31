# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Changed

- Editor level 0 leaves out devices that have nothing but buttons.
- Editor level 1: tiles of a device that is not reachable keep their colours and get a small sign.
- Moving the speed slider no longer draws the page below the knob again, which left lines on a
  Fire tablet.

### Added

- Editor level 2 (when-then): several rows, each with a trigger from the manifest, tiles that
  wait for a trigger, positions and own actions of level 2. Levels 1 and 2 share the six
  places. The view with stacks works there, too. Pictures for a remote control in `example-train`, and one in the example manifest
  `railway`.

## [0.1.0] - 2026-12-30

First release. "Changed" refers to development builds that were called `kidblocks`.

### Changed

- The project is called BriCode, as a part of BriTronic. The library is included with
  `#include <BriCode.h>`, its namespace is `bricode`, and the built editor consists of
  `bricode.js` and `bricode.css`. The editor keeps its settings on the tablet under the new
  name, so a tablet starts with empty places once and fetches its chains from the device.
- The documentation in `docs/` is English.
- The licence is the GPL-3.0 instead of the MIT License, with an additional permission for the
  binary libraries of Espressif, see `NOTICE`.
- A recorded chain gets a train as far as driving by hand did, also if the slider was moved. Before,
  it tended to go further, above all at slow speeds. The chain has a few more tiles for that.

### Added

- Planning documents: concept, architecture, draft contracts and work packages.
- Contracts v1 in `spec/`: JSON Schemas for programs, device manifests and the runtime API,
  with examples, invalid examples and test vectors for levels 1 to 3.
- `tools/check-spec`, which checks all of them, and CI.
- Library for Arduino and PlatformIO with the engine for programs of levels 1 and 2: loads and
  checks manifests and programs, runs them without blocking and without allocating memory,
  and carries out immediate actions. Depends on ArduinoJson 7.
- Host tests, including a runner for the test vectors, and the example `BlinkStory`.
- Editor in `web/`: level 0 (trying things out) built from the device manifest, parent area,
  base icon set, and runtimes for a WebSocket and for tests.
- Editor, level 0: a slider for the speed of a motor, in addition to the three tiles.
- Editor, parent area: what slow, medium and fast mean for each motor, with a button to try it.
- Editor level 1 (picture chain): build a row of tiles by tapping and dragging, repeat it, try
  tiles at once, start it, and see which tile the device is at. A motor can always be driven by
  hand beside the stop button.
- Editor level 1: six places for chains. Whatever is built in a place is stored on the device by
  itself (`p1` to `p6`), so that it can be started there without the tablet.
- Editor: a button beside the right lock leads from level 1 to driving by hand (the view of
  level 0) and back with one tap.
- Editor level 1: a camera records what is driven by hand, with its speeds and pauses, as a chain
  that can be played again. For devices with `maxLevel` 2 or higher.
- Editor level 1: a button behind the row clears the whole chain. As long as the place is empty,
  the same button brings the chain back.
- Editor: levels 0 and 1 choose the arrangement and the size of the tiles by the size of the
  screen, so that everything is in view as long as tiles of 64 px allow it. The camera and the
  button that clears the chain are below the places. Example manifest `railway`.
- Editor level 1: the bar around the stop button has the sounds of the device (at most three)
  instead of the three tiles for the speed; the slider sets the speed.
- Picture `light-blink` in the base icon set, for custom actions.
- The editor can be put on the home screen of a tablet, with a name and a picture
  (`app.json`, `app-icon.png`). Opened from there it fills the screen.
- Custom actions with `until` in the manifest: a program waits at the action until the device
  reports that event, also in level 1. Example manifest `station` with pictures.
- Minimum time: if two steps of a rule change the same property of a device, the first one stays
  at least 0.5 s. `hold` in the manifest changes that for a capability or a custom action, and
  `changes` tells which capability a custom action belongs to.
- Runtime API: the state `rgb` is `none` while a light shows several colors at once.
- Example icon set `example-train` and manifest `station`: lamps that pulse, run along and shine like a
  rainbow.
- Editor level 1: a button switches to a view in which tiles that act at the same time stand on
  top of each other. The program stays the same. New pictures `view-row` and `view-stacks`.
