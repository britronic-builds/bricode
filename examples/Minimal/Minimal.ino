// Smallest sketch that uses the library: prints its version.
#include <BriCode.h>

void setup() {
  Serial.begin(115200);
  Serial.println("BriCode " BRICODE_VERSION);
}

void loop() {}
