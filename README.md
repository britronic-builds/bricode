# BriCode

**English** | [Deutsch](README.de.md)

BriCode is a visual programming environment with pictures instead of text. On a tablet,
children build programs from picture tiles and use them to control real motors, lights and
sounds on ESP32, Arduino and M5Stack.

It is meant for kids from about age 5 who cannot read yet: amounts instead of numbers, and a
selectable age level that grows with the child. ScratchJr moves characters on the screen,
BriCode controls a real device. The block-based editor is a web page that the device can
serve without internet or an account.

![The editor on a tablet: a chain of picture tiles above, the tiles to choose from below](docs/images/level1/drive.png)

BriCode is not tied to one product. A device describes what it has (motors, lights,
sensors, buttons) and the editor builds the matching tiles. Programs run on the device,
not in the browser.

| Part | What it is |
|---|---|
| `spec/` | Contracts: program format, device manifest, runtime API, shared test vectors |
| `src/` | Engine: C++ interpreter for microcontrollers (Arduino and PlatformIO), no hardware dependency |
| `web/` | Editor and simulator for tablets, served by the device or run stand-alone |

First user: [BriNode](https://github.com/britronic-builds/brinode), which controls LEGO
trains with an M5Stack.

LEGO® is a trademark of the LEGO Group, which does not sponsor, authorize or endorse this
project.

Status: the contracts in [spec/](spec/README.md) are defined. The engine runs programs of
levels 1 and 2. The editor ([web/](web/README.md)) has level 0 (direct control without
programs), level 1 (picture chain), level 2 (when-then) and the parent area. Level 3 and the
simulator are still missing. See [docs/roadmap.md](docs/roadmap.md) and
[docs/STATUS.md](docs/STATUS.md).

## Development

```sh
cd tools/check-spec && npm ci && npm run check   # schemas, examples, vectors
cd web && npm ci && npm run format:check && npm run lint && npm test
cd web && npm run dev                            # editor in the browser, without a device
cd web && npm run test:e2e                       # browser tests
pio test -e native                               # host tests
```

## Using the engine

The library works with PlatformIO and the Arduino IDE and needs
[ArduinoJson](https://arduinojson.org) 7 and a compiler for C++14 or later. Implement
`bricode::Host`, describe your device in a manifest and call `tick()` from your loop.
[examples/BlinkStory](examples/BlinkStory/BlinkStory.ino) shows all of it with one LED and one
button; the API is documented in [src/bricode/engine.h](src/bricode/engine.h) and
[types.h](src/bricode/types.h).

License: [GPL-3.0](LICENSE), with an additional permission for the binary libraries of
Espressif, see [NOTICE](NOTICE).
