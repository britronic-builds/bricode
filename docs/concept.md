# Concept: programming for children from the age of 5

Audience: children from about 5 years on, at a tablet. Reading is never required. Reading
numbers helps but must not be required. The same environment grows with the child: up to
real blocks for school children and adults.

BriCode is "like Blockly, but for children and very simple". What is programmed is
defined by the device: a train, a robot arm, a string of lights, a model house.

## Guidelines

1. **Pictures instead of words.** Every tile is a picture. Text only in the parent area.
2. **Amounts instead of numbers.** Duration, speed and repetition are shown as an amount
   (dots like on a die, the filling of an hourglass, turtle/hare). The digit stands small
   beside it: who knows numbers reads them, who does not counts dots.
3. **Try it right away.** Tapping a tile makes it happen at once on the real device. The
   program is just a row of such tiles.
4. **Nothing can break.** Every row can always be run; there are no error messages. Tiles
   that do not fit do not snap in at all.
5. **Large targets.** Tiles at least 64 × 64 px, dragging with one finger, generous
   snapping. No double tap and no long press as a required gesture.
6. **See what is running.** While the program runs, the active tile lights up.
7. **Red stop button**, always in the same place, always visible.
8. **The device determines the tiles.** The editor only shows what the connected device
   really has ([device-manifest.md](device-manifest.md)). No child sees a tile that does
   nothing.

## Age levels

The level can be chosen. It hides what would still be too much; it changes nothing about
the program. All levels edit the same format ([program-format.md](program-format.md)).

| Level | Name | Age about | Presentation | What is added |
|---|---|---|---|---|
| 0 | Trying out | from 3 | large buttons, no program | switch things directly |
| 1 | Picture chain | from 5 | one row, from left to right | order, waiting, repeating |
| 2 | When-then | from 6 | several rows with a trigger | events, wait-until, numbers as an alternative |
| 3 | Blocks | from 8 | Blockly, vertical, with text | if/else, variables, comparisons, messages |

**Choosing the level.** In the parent area, as one picture per level. The device can set
a highest level (manifest), a project can leave levels out. The ages are guidance and
appear only in the parent area; the child sees pictures, not numbers.

**Driving by hand.** From level 1 on, a button in the lower bar leads directly to the
view of level 0 and back again, without changing the chosen level.

**Moving up.** A program from level 1 opens unchanged in levels 2 and 3. The pictures
stay the same, so that the transition feels familiar: the tile becomes a row, the row
becomes a block.

**Moving down.** If a program contains elements of a higher level, the lower level shows
it and lets it be started, but not changed. Level 1 then shows the row with the start, pale. Exception: numbers for speed and duration in
a simple row, as a recording contains them, can be edited in level 1.

### Level 0 – trying out

One large control per capability of the device: the motor as three pictures (back · stop ·
forward) or as a slider, light on/off, colour as blobs of colour, sound as a picture. It
serves for getting to know the device and as a test page. A device that has nothing but
buttons of its own, like a remote control, is left out.

### Level 1 – picture chain

A single horizontal row, read like a picture story. It always begins with the green start
flag.

```
 🏁 ▶ [🚂→ 🐢] [⏳●●] [🚂 ■] [💡 yellow] [⏳●] [🚂← 🐇] [⏳●●●] [🚂 ■]
```

| Tile | Meaning | Set by tapping |
|---|---|---|
| Motor forward / back | motor on | speed: turtle · dog · hare |
| Motor stop | motor off | – |
| Hourglass | wait | 1 · 2 · 3 dots (short · medium · long) |
| Lamp | light on/off | – |
| Blob of colour | colour of a light | choice of colour blobs |
| Sound | play a sound | choice of pictures |
| Repeat arrow at the end of the row | row from the start | once · die faces 2–6 · forever |
| Own action of the device | what the manifest describes; some wait for the child, for example until it taps a picture on the device | choice of pictures |

Tapping a tile cycles through its settings: no menu, no dialog. If there are several
devices, their tiles stand on the shelf in groups with the picture of the device. If two
devices have the same tile, it also carries a small picture of its device in the row.

**At the same time.** A button below the places changes the view: what the device does at
the same time then stands on top of each other in a stack, and the row only goes on to the
right where time passes. A tile dropped onto a stack joins it, unless it changes the same
thing as another tile there; then it gets a place of its own. The program is the same in
both views.

**Recording.** A camera below the places records: what the child drives by hand and taps
on the shelf becomes the row, with the same speeds and pauses. Recorded tiles carry a red
dot; tapping switches to the usual values and back. Tapping the camera once more, the
flag or stop ends the recording.

Direction, speed and sounds (three at most) of a device with a motor are always there
beside the stop button, here too: the child can drive by hand at any time. A running
chain then ends; a sound does not end it.

### Level 2 – when-then

Several rows below each other. Every row begins with a trigger tile.

| Trigger | Picture |
|---|---|
| Start | green flag |
| Sensor sees a colour | eye + blob of colour |
| Button pressed | picture of the control with the button marked |
| Something is near | hand in front of the sensor |
| Button on the device | finger |
| Own event of the device | picture from the manifest |

```
 👁🔴 ▶ [💡 red]
 👁🟢 ▶ [💡 green] [🚂→ 🐇]
 🏁   ▶ [🚂→ 🐢]
```

The triggers lie on the shelf, on a green group with a broad edge on the left. Tapping one
adds a row, dragging one puts the row between others. In the row, a tap on the trigger goes
through its forms (the buttons of a remote control, the colours); dragging it moves the row or
throws it away. The chosen row has a dark frame: it gets the tiles tapped on the shelf. Every
row has its own repeat arrow. The button for the view with stacks applies to all rows.

A large green flag above the places starts all rows. Rows with a start flag begin at once, all
at the same time; the others blink until their trigger fires. A button pressed on the device
makes the triggers flash that it belongs to, also before the start, so that a child finds the
right one.

In addition: a wait-until tile per trigger, a tile that stops everything, and actuators with
positions (left · middle · right). Levels 1 and 2 share the six places; a chain opens on
level 2 as its first row.

Not built yet (KB-10): a repeat bracket around a part of the row, numbers as an alternative to
amounts (keypad with large digits, the dots are shown as well).

### Level 3 – blocks

Blockly with the Zelos renderer (similar to Scratch). Vertical, with text, numbers,
variables, if/else, comparisons. Blocks carry the same pictures as the tiles.

## Why not just Blockly?

- Blockly has no ready-made horizontal layout without text. Toolbox, bin, zoom and
  context menus are made for readers; the blocks are too small for children's fingers
  and demand precise dragging.
- A row of tiles is technically simple: a list, dragging with pointer events. That is
  little code, fully under our own control and small enough for the flash memory of a
  microcontroller.
- Blockly shows its strength where it is needed: nesting, expressions, variables. It is
  loaded only in level 3.

## Pictures

- A **base icon set** in BriCode covers everything general: start, stop, waiting,
  repeating, speed, colours, light, sound, motor, eye, hand, finger.
- A project brings an **icon set of its own** (train, switch, barrier) and assigns a
  picture to every device and every own action in the manifest.
- If a picture is missing, the editor takes the general picture of the capability. There
  is never a tile without a picture.
- SVG, one set for tiles and blocks; embedding projects can also use it for a display of
  their own.

## Parent area

Behind a simple lock (for example holding both corners for three seconds): choose the
level, language, manage programs, set symbolic values (how fast is "hare"), reading aloud
on/off. What the project needs in addition (pairing devices, Wi-Fi, update) belongs to
the project; the parent area has a place to hook it in.

## Help for operating

Optionally the tablet reads the meaning of a tile aloud when it is tapped (Web Speech
API); this can be switched off. The texts for it are stored per language with the icon
set.

## Open design questions (to be settled with children)

- Do five-year-olds understand the dots of the hourglass as a duration? Alternative: the
  length of the tile.
- Speed as animal pictures or as the needle of a speedometer?
- Is one row enough in level 1, or is a second one wanted early?
- Does the child choose the level itself (by a picture), or only the parents?

Level 2 was built before these questions were settled (K65).
