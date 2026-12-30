# Roadmap and work packages

Every work package (KB) is cut for **one** implementation session. A package is written
out in `docs/workpackages/` before it starts; the ones that are not started yet are
outlined here. Finished packages are removed from `docs/workpackages/`; what they
delivered is described by the code, `CHANGELOG.md` and [decisions.md](decisions.md).

## Milestones

| | Goal | Acceptance |
|---|---|---|
| **K1** | Contracts are in place, the engine runs programs of levels 1 and 2 | Test vectors green on the PC; the example builds for ESP32 |
| **K2** | Editor levels 0 and 1 in the browser against the simulator | A child builds a picture chain in the simulator and starts it |
| **K3** | First use in the train firmware | A picture chain from the tablet drives the real train |
| **K4** | Levels 2 and 3, age levels complete | A when-then program and a Blockly program run on the device |
| **K5** | Publication | Engine in the Arduino Library Manager, editor as a release package, guide for own projects |

## Work packages

| KB | Title | Needs | State |
|---|---|---|---|
| KB-01 | Repository skeleton and contracts: schemas, examples, test vectors, CI | – | done |
| KB-02 | Engine levels 1 and 2 with host tests and vector runner | KB-01 | done |
| KB-03 | Engine: runtime API building block (`ApiSession`, `ProgramStore`), level 3 (expressions, variables, messages), Arduino examples | KB-02 | open |
| KB-04 | Web skeleton, base icon set, level 0, choice of level in the parent area | KB-01 | done |
| KB-05 | Simulator: engine as WebAssembly, devices from the manifest as pictures that can be operated | KB-02, KB-04 | open |
| KB-06 | Editor level 1 (picture chain) | KB-04 | done |
| KB-07 | Editor level 2 (when-then): rows with triggers, waiting for a trigger, positions | KB-06 | done |
| KB-08 | Editor level 3 (Blockly), same pictures, switching between the levels | KB-07, KB-03 | open |
| KB-09 | Publication: release procedure, web package as a release file, guide "connecting your own project", Library Manager | everything | open |
| KB-10 | Editor level 2, second part: repeat bracket around a part of a row, numbers with a keypad | KB-07 | open |

## Order

- KB-06 came before KB-05 (K45): K3 was thereby possible before K2, which still needs the
  simulator.
- No package needs hardware. Acceptance on the real device happens in the embedding
  project.
- Wish from the first tries: several programs side by side. KB-07 covers that: every row is
  a rule, and all rows with a start flag run at the same time.
- KB-07 came before the open design questions from [concept.md](concept.md) were settled
  with a child (K65). KB-10 should wait for what children do with level 2.

## Starting a session

> Read `CLAUDE.md` and implement work package `docs/workpackages/KB-XX-….md` completely.
> Work on branch `kb/XX-…`, open a pull request at the end and update `docs/STATUS.md`.
