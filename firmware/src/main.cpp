/*
 * GridSentinel ESP32 energy-audit node (12 V DC tabletop demo rig ONLY).
 *
 *   INA219 #0  0x40  "transformer / feeder" side   (no address pads bridged)
 *   INA219 #1  0x41  House 1                        (A0 bridged)
 *   INA219 #2  0x44  House 2                        (A1 bridged)
 *   INA219 #3  0x45  House 3                        (A0 + A1 bridged)
 *   SSD1306 OLED 128x64 at 0x3C on the same I2C bus (SDA 21, SCL 22)
 *
 * Every 2 s it publishes JSON to  gs/node/<NODE_ID>/energy  and, when the transformer side
 * exceeds the sum of the meters by more than IMBALANCE_PCT for 3 readings, to  .../alert
 *
 * SAFETY: never connect any part of this rig to 230 V mains. INA219 is rated to 26 V DC.
 */
#include <Arduino.h>
#include <WiFi.h>
#include <Wire.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <Adafruit_INA219.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
#include "secrets.h"   // copy include/secrets.example.h to include/secrets.h and edit

#ifndef NODE_ID
#define NODE_ID "DT-BBSR-01"
#endif
static const float IMBALANCE_PCT = 8.0f;
static const int ALERT_READINGS = 3;
static const uint32_t PERIOD_MS = 2000;

Adafruit_INA219 ina[4] = {Adafruit_INA219(0x40), Adafruit_INA219(0x41), Adafruit_INA219(0x44), Adafruit_INA219(0x45)};
bool inaOk[4] = {false, false, false, false};
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
bool oledOk = false;

WiFiClient net;
PubSubClient mqtt(net);
float energyDtWh = 0;
int streak = 0;
uint32_t lastMs = 0;

void connectWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
  Serial.print("WiFi");
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) { delay(250); Serial.print("."); }
  Serial.println(WiFi.status() == WL_CONNECTED ? " connected " + WiFi.localIP().toString() : " FAILED");
}

void connectMqtt() {
  if (mqtt.connected() || WiFi.status() != WL_CONNECTED) return;
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  String id = String("gs-") + NODE_ID + "-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  if (mqtt.connect(id.c_str())) Serial.println("MQTT connected");
  else Serial.printf("MQTT failed rc=%d\n", mqtt.state());
}

void show(float pDt, float pMeters, float imb) {
  if (!oledOk) return;
  oled.clearDisplay();
  oled.setTextSize(1);
  oled.setTextColor(SSD1306_WHITE);
  oled.setCursor(0, 0);  oled.println(NODE_ID);
  oled.printf("DT    : %.2f W\n", pDt);
  oled.printf("Meters: %.2f W\n", pMeters);
  oled.setTextSize(2);
  oled.setCursor(0, 32); oled.printf("%5.1f%%", imb);
  oled.setTextSize(1);
  oled.setCursor(0, 54); oled.print(streak >= ALERT_READINGS ? "ALERT: check hook" : (mqtt.connected() ? "online" : "offline"));
  oled.display();
}

void setup() {
  Serial.begin(115200);
  Wire.begin(21, 22);
  for (int i = 0; i < 4; i++) {
    inaOk[i] = ina[i].begin();
    if (inaOk[i]) ina[i].setCalibration_16V_400mA();   // best resolution for the small 12 V loads
    Serial.printf("INA219 #%d %s\n", i, inaOk[i] ? "ok" : "NOT FOUND - check wiring/address pads");
  }
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  connectWifi();
  connectMqtt();
}

void loop() {
  connectWifi();
  connectMqtt();
  mqtt.loop();
  uint32_t now = millis();
  if (now - lastMs < PERIOD_MS) return;
  float dt = (lastMs == 0 ? PERIOD_MS : now - lastMs) / 1000.0f;
  lastMs = now;

  float p[4];
  for (int i = 0; i < 4; i++) p[i] = inaOk[i] ? ina[i].getPower_mW() / 1000.0f : 0.0f;  // watts
  float meters = p[1] + p[2] + p[3];
  float imb = p[0] > 0.05f ? (p[0] - meters) / p[0] * 100.0f : 0.0f;
  energyDtWh += p[0] * dt / 3600.0f;
  streak = imb > IMBALANCE_PCT ? streak + 1 : 0;

  JsonDocument doc;
  doc["node"] = NODE_ID;
  doc["ts"] = (uint32_t)(time(nullptr) > 100000 ? time(nullptr) : 0);  // server uses its own clock if 0
  doc["p_dt_w"] = p[0];
  JsonArray arr = doc["p_meters_w"].to<JsonArray>();
  arr.add(p[1]); arr.add(p[2]); arr.add(p[3]);
  doc["imbalance_pct"] = imb;
  doc["e_dt_wh"] = energyDtWh;
  char buf[256];
  size_t n = serializeJson(doc, buf);
  String base = String("gs/node/") + NODE_ID;
  mqtt.publish((base + "/energy").c_str(), buf, n);
  if (streak == ALERT_READINGS) {
    char a[96];
    snprintf(a, sizeof(a), "{\"node\":\"%s\",\"imbalance_pct\":%.2f}", NODE_ID, imb);
    mqtt.publish((base + "/alert").c_str(), a);
  }
  Serial.printf("DT %.3f W | meters %.3f W | imbalance %.1f%%\n", p[0], meters, imb);
  show(p[0], meters, imb);
}
