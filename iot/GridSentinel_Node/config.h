// =====================================================================
//  GridSentinel ESP32 node — settings you may change
//  Wi-Fi and MQTT details live in secrets.h (copy secrets.example.h).
// =====================================================================
#pragma once

// ---------- identity ----------
#ifndef NODE_ID
#define NODE_ID "DT-BBSR-01"          // shows on the OLED and in MQTT topics
#endif

// ---------- pins (ESP32 DevKit) ----------
#define PIN_SDA        21             // I2C data  -> all INA219 SDA + OLED SDA
#define PIN_SCL        22             // I2C clock -> all INA219 SCL + OLED SCL
#define PIN_BUZZER     25             // -> 1 kΩ -> NPN base (buzzer driver)
#define PIN_RELAY      26             // -> relay module IN

// Most blue 1-channel relay modules switch ON when IN is pulled LOW.
// If your relay clicks the opposite way, change this to false.
#define RELAY_ACTIVE_LOW true

// ---------- I2C addresses ----------
#define ADDR_TRANSFORMER 0x40         // INA219 #0, no pads bridged
#define ADDR_HOUSE1      0x41         // INA219 #1, bridge A0
#define ADDR_HOUSE2      0x44         // INA219 #2, bridge A1
#define ADDR_HOUSE3      0x45         // INA219 #3, bridge A0 + A1
#define ADDR_OLED        0x3C         // some OLEDs use 0x3D

// ---------- theft rule ----------
#define IMBALANCE_ALERT_PCT  8.0f     // transformer vs sum of meters
#define ALERT_READINGS       3        // consecutive readings above the limit
#define MIN_TRANSFORMER_W    0.05f    // below this, everything is off: no %
#define SAMPLE_MS            2000     // one reading + MQTT message every 2 s

// ---------- time (NTP) ----------
#define NTP_SERVER   "pool.ntp.org"
#define TZ_OFFSET_S  19800            // IST = UTC + 5:30
