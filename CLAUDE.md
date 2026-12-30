# Working rules for this repository (BriCode)

BriCode is a programming environment for children: a tile editor for the tablet, an
interpreter for microcontrollers and the contracts between them. Its first user is
`britronic-builds/brinode` (LEGO trains with an M5Stack). This repository, however, knows
neither LEGO nor M5Stack: everything specific to a device comes in through the device
manifest and through adapters of the embedding project.

These rules apply to everyone who changes the repository, people and coding agents alike.
Larger pieces of work are cut into work packages (`docs/roadmap.md`); one session
implements exactly one package.

## Read first

1. This file.
2. Your work package `docs/workpackages/KB-*.md`, if there is one: goal, scope,
   acceptance.
3. `docs/architecture.md`: parts, contracts, dependency rules.
4. Only the further documents your task names.

## Ground rules

- **Keep to the scope.** Build only what the task says. If you notice something outside
  it, note it in `docs/STATUS.md` under "Observations" instead of building it.
- **Nothing specific to a product.** No train, no LEGO, no M5Stack in the code of engine
  and editor. Examples and icon sets may show concrete things, but they live separately
  (`spec/examples/`, `web/iconsets/`) and can be exchanged.
- **Do not change contracts silently.** `spec/` (program format, device manifest, runtime
  API) and the public C++ API of the engine are contracts with embedding projects. A
  change needs an entry in `docs/decisions.md`, the update of the description in `docs/`,
  of the schemas, the examples and the test vectors in the same commit, and an entry in
  `CHANGELOG.md`.
- **One truth for both sides.** Engine and editor/simulator are checked against the same
  test vectors in `spec/vectors/`. Who changes behaviour changes the vector first.
- **Assume that no hardware is available.** The engine is pure C++ with host tests; the
  editor is tested in the browser. Never claim that something was tested on a device or
  with a child.
- **For children from the age of 5.** No text in the children's levels, large targets (at
  least 64 px), no required gestures other than tapping and dragging with one finger, no
  error messages. Every deviation needs a reason in `docs/decisions.md`.
- **Third-party code.** Only licences that fit the GPL-3.0 (MIT, BSD, Apache-2.0, ISC, OFL for
  fonts, CC0/CC-BY for pictures with attribution). Blockly is Apache-2.0.
- **No personal data.** No real names, e-mail addresses, host names, network names or
  paths of a developer machine in code, tests, fixtures or documentation.

## Conventions

| Topic | Rule |
|---|---|
| Language | English everywhere: code, comments, documentation, commit messages, changelog. Children's levels without text; parent area in German and English. |
| Engine | C++17, no exceptions, no RTTI, no `delay()`, no dynamic allocation after a program was loaded. PlatformIO and Arduino IDE. Tests: Unity (`pio test -e native`). `clang-format`. |
| Web | TypeScript, Vite, no large framework. Tests: Vitest and Playwright. `prettier` and `eslint`. |
| Code style | As clean as possible: no fallbacks for cases that are very unlikely and make the code complicated. Explain what is not obvious in a comment. |
| Branches | `kb/<number>-<short-name>`, one pull request per work package. |
| Commits | Imperative, prefixed with the area: `engine: restart a rule when its trigger fires again`. No model names in commits, pull request texts or code. |

## Before a pull request

1. All acceptance criteria are met, tests and builds are green.
2. `docs/STATUS.md` is updated: state, what was delivered, what stayed open.
3. Documents that the change makes outdated are corrected in the same pull request.
4. The description says what was built, what was tested (and how), and what was **not**
   tested.
