#!/bin/sh
# The engine must not know any hardware or framework: src/bricode may only include the
# C and C++ standard library, ArduinoJson and its own files, and must not call the Arduino API.
set -eu
cd "$(dirname "$0")/.."

allowed='<(ArduinoJson\.h|new|(stddef|stdint|string)\.h)>|"[a-z_]+\.h"'
includes=$(grep -rnE '^[[:space:]]*#[[:space:]]*include' src/bricode) || {
  echo "no source files found in src/bricode" >&2
  exit 1
}
status=0
if echo "$includes" | grep -vE "include[[:space:]]*($allowed)"; then
  echo "error: includes above are not allowed in src/bricode" >&2
  status=1
fi
if grep -rnwE '(delay|delayMicroseconds|millis|micros|yield|pinMode|digitalWrite|digitalRead|analogWrite|Serial|PROGMEM)|ifn?def ARDUINO|defined\(ARDUINO\)' src/bricode; then
  echo "error: Arduino API used in src/bricode" >&2
  status=1
fi
[ "$status" -eq 0 ] && echo "src/bricode is free of Arduino"
exit "$status"
