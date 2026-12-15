// Upload this FIRST. It lists every I2C device the ESP32 can see.
// Expected: 0x3C (OLED), 0x40, 0x41, 0x44, 0x45 (the four INA219).
// Missing address → check SDA/SCL/3V3/GND wires and the A0/A1 solder pads.
#include <Wire.h>

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  delay(500);
}

void loop() {
  Serial.println("Scanning I2C...");
  int found = 0;
  for (uint8_t a = 1; a < 127; a++) {
    Wire.beginTransmission(a);
    if (Wire.endTransmission() == 0) {
      const char* what = a == 0x3C || a == 0x3D ? "OLED" :
                         a == 0x40 ? "INA219 #0 transformer" : a == 0x41 ? "INA219 #1 house 1" :
                         a == 0x44 ? "INA219 #2 house 2" : a == 0x45 ? "INA219 #3 house 3" : "unknown";
      Serial.printf("  found 0x%02X  %s\n", a, what);
      found++;
    }
  }
  Serial.printf("%d device(s). Expected 5.\n\n", found);
  delay(3000);
}
