// Runs a small program without network or editor: an LED blinks three times when the board
// starts, and glows for a while whenever the button is pressed.
//
// Wiring: a push button between BUTTON_PIN and GND. If the board has no built-in LED, connect
// one with a series resistor between LED_PIN and GND.
#include <Arduino.h>
#include <BriCode.h>

#ifndef LED_PIN
#ifdef LED_BUILTIN
#define LED_PIN LED_BUILTIN
#else
#define LED_PIN 2
#endif
#endif

#ifndef BUTTON_PIN
#define BUTTON_PIN 4
#endif

// What this device has. "dim" is missing on purpose: this LED knows only on and off.
const char kManifest[] = R"({
  "v": 1,
  "project": { "id": "blink-story", "name": "Blink story" },
  "maxLevel": 2,
  "devices": [
    { "role": "lamp1", "name": "Lamp", "icon": "lamp",
      "caps": { "light": { "levels": { "off": 0, "bright": 100 } } } },
    { "role": "panel1", "name": "Button", "icon": "panel",
      "caps": { "buttons": { "buttons": [{ "name": "green", "icon": "button-green" }] } } }
  ]
})";

// What a child would build from tiles.
const char kProgram[] = R"({
  "v": 1,
  "name": "Blink story",
  "level": 2,
  "rules": [
    { "when": { "type": "start" }, "do": [
      { "op": "repeat", "count": 3, "do": [
        { "op": "light.set", "dev": "lamp1", "level": "bright" },
        { "op": "wait", "time": 0.3 },
        { "op": "light.set", "dev": "lamp1", "level": "off" },
        { "op": "wait", "time": 0.3 }
      ] }
    ] },
    { "when": { "type": "button", "dev": "panel1", "button": "green" }, "do": [
      { "op": "light.set", "dev": "lamp1", "level": "bright" },
      { "op": "wait", "time": "medium" },
      { "op": "light.set", "dev": "lamp1", "level": "off" }
    ] }
  ]
})";

// Connects the engine with the hardware.
class Board : public bricode::Host {
 public:
  bool perform(const bricode::Action& action) override {
    if (action.op != bricode::Op::LightSet) return false;
    digitalWrite(LED_PIN, action.value > 0 ? HIGH : LOW);
    return true;
  }
};

Board board;
alignas(8) uint8_t memory[1024];
bricode::Engine engine(board, memory, sizeof(memory));

void report(const char* what, const bricode::LoadResult& result) {
  Serial.print(what);
  Serial.print(": ");
  Serial.println(result.ok() ? "ok" : bricode::errorName(result.code));
}

// Reports each press once, after the contacts have settled.
void readButton(uint32_t now) {
  static bool pressed = false;
  static uint32_t changedAt = 0;
  const bool down = digitalRead(BUTTON_PIN) == LOW;
  if (down == pressed || now - changedAt < 30) return;
  pressed = down;
  changedAt = now;
  if (pressed) engine.notify(bricode::Event::button("panel1", "green"));
}

void setup() {
  Serial.begin(115200);
  pinMode(LED_PIN, OUTPUT);
  pinMode(BUTTON_PIN, INPUT_PULLUP);

  report("manifest", engine.setManifest(kManifest, sizeof(kManifest) - 1));
  report("program", engine.load(kProgram, sizeof(kProgram) - 1));
  Serial.print("engine memory in bytes: ");
  Serial.println(static_cast<unsigned>(engine.memoryUsed()));
  engine.start();
}

void loop() {
  const uint32_t now = millis();
  readButton(now);
  engine.tick(now);
}
