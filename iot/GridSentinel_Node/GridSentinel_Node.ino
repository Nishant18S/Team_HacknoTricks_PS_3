/*
 * ===================================================================
 *  GridSentinel – ESP32 energy-balance node  (Team HacknoTricks)
 *  Odisha Energy Innovation Hackathon 2027 · PS-03
 * ===================================================================
 *  What it does, every 2 seconds:
 *    1. Reads power on 4 INA219 sensors: the "transformer" and 3 "houses".
 *    2. Imbalance % = (transformer − sum of houses) ÷ transformer × 100.
 *    3. Shows the numbers on the OLED.
 *    4. Publishes them over Wi-Fi to MQTT:   gs/node/<NODE_ID>/energy
 *    5. If imbalance > 8 % for 3 readings in a row: beeps the buzzer and
 *       publishes                             gs/node/<NODE_ID>/alert
 *  It listens for officer commands on        gs/node/<NODE_ID>/cmd
 *       {"cmd":"isolate"}  relay cuts the hook line (only on officer request)
 *       {"cmd":"restore"}  relay reconnects the hook line
 *       {"cmd":"ack"}      officer acknowledged: buzzer stops
 *       {"cmd":"ping"}     node answers on      gs/node/<NODE_ID>/status
 *
 *  12 V DC demo rig ONLY. Never connect anything to 230 V mains.
 *
 *  Libraries (Arduino IDE → Tools → Manage Libraries):
 *    Adafruit INA219 · Adafruit SSD1306 · Adafruit GFX Library
 *    PubSubClient (Nick O'Leary) · ArduinoJson (Benoit Blanchon, v7)
 *  Board: "ESP32 Dev Module" (esp32 by Espressif Systems)
 * ===================================================================
 */
#include <Arduino.h>
#include <WiFi.h>
#include <Wire.h>
#include <time.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <Adafruit_INA219.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

#include "config.h"
#if __has_include("secrets.h")
#include "secrets.h"
#else
#warning "secrets.h not found: using secrets.example.h. Copy it to secrets.h and set your Wi-Fi."
#include "secrets.example.h"
#endif

// ---------------------------------------------------------------- hardware
Adafruit_INA219 ina[4] = {
  Adafruit_INA219(ADDR_TRANSFORMER), Adafruit_INA219(ADDR_HOUSE1),
  Adafruit_INA219(ADDR_HOUSE2),      Adafruit_INA219(ADDR_HOUSE3)
};
const char* INA_NAME[4] = {"Transformer", "House 1", "House 2", "House 3"};
bool inaOk[4] = {false, false, false, false};

Adafruit_SSD1306 oled(128, 64, &Wire, -1);
bool oledOk = false;

WiFiClient net;
PubSubClient mqtt(net);
String topicEnergy, topicAlert, topicCmd, topicStatus;

// ---------------------------------------------------------------- state
float powerW[4] = {0, 0, 0, 0};
float metersW = 0, imbalancePct = 0, energyDtWh = 0;
int   streak = 0;
bool  alertActive = false;      // imbalance alert raised and not yet cleared
bool  acknowledged = false;     // officer pressed "acknowledge"
bool  isolated = false;         // relay has cut the hook line
uint32_t lastSampleMs = 0, lastWifiTryMs = 0, lastMqttTryMs = 0;

// ---------------------------------------------------------------- helpers
void relayWrite(bool energise) {
  // energise = isolate. NC contact opens when the relay is energised.
  digitalWrite(PIN_RELAY, (energise ^ RELAY_ACTIVE_LOW) ? HIGH : LOW);
}

void beep(int ms) {
  digitalWrite(PIN_BUZZER, HIGH);
  delay(ms);
  digitalWrite(PIN_BUZZER, LOW);
}

uint32_t nowEpoch() {
  time_t t = time(nullptr);
  return t > 1700000000 ? (uint32_t)t : 0;   // 0 = clock not set yet; server uses its own time
}

void publishStatus(const char* event) {
  if (!mqtt.connected()) return;
  JsonDocument d;
  d["node"] = NODE_ID;
  d["ts"] = nowEpoch();
  d["event"] = event;
  d["isolated"] = isolated;
  d["alert"] = alertActive;
  d["ip"] = WiFi.localIP().toString();
  d["rssi"] = WiFi.RSSI();
  char buf[256];
  size_t n = serializeJson(d, buf);
  mqtt.publish(topicStatus.c_str(), (const uint8_t*)buf, n, true);   // retained
}

// ---------------------------------------------------------------- MQTT commands
void onMessage(char* topic, byte* payload, unsigned int len) {
  JsonDocument d;
  if (deserializeJson(d, payload, len)) return;
  const char* cmd = d["cmd"] | "";
  Serial.printf("[cmd] %s\n", cmd);
  if (!strcmp(cmd, "isolate")) {           // officer decided to cut the hook line
    isolated = true;  relayWrite(true);  publishStatus("isolated");
  } else if (!strcmp(cmd, "restore")) {
    isolated = false; relayWrite(false); publishStatus("restored");
  } else if (!strcmp(cmd, "ack")) {
    acknowledged = true; digitalWrite(PIN_BUZZER, LOW); publishStatus("acknowledged");
  } else if (!strcmp(cmd, "ping")) {
    publishStatus("pong");
  }
}

// ---------------------------------------------------------------- connectivity (non-blocking retries)
void keepWifi() {
  if (WiFi.status() == WL_CONNECTED) return;
  if (millis() - lastWifiTryMs < 10000 && lastWifiTryMs != 0) return;
  lastWifiTryMs = millis();
  Serial.printf("[wifi] connecting to %s\n", WIFI_SSID);
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
}

void keepMqtt() {
  if (WiFi.status() != WL_CONNECTED || mqtt.connected()) return;
  if (millis() - lastMqttTryMs < 5000 && lastMqttTryMs != 0) return;
  lastMqttTryMs = millis();
  String id = String("gs-") + NODE_ID + "-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  // Last-will: the broker tells the server if this node disappears.
  String will = String("{\"node\":\"") + NODE_ID + "\",\"event\":\"offline\"}";
  if (mqtt.connect(id.c_str(), topicStatus.c_str(), 1, true, will.c_str())) {
    Serial.println("[mqtt] connected");
    mqtt.subscribe(topicCmd.c_str());
    publishStatus("online");
  } else {
    Serial.printf("[mqtt] failed, state %d (check MQTT_HOST and firewall port 1883)\n", mqtt.state());
  }
}

// ---------------------------------------------------------------- display
void drawOled() {
  if (!oledOk) return;
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1);
  oled.setCursor(0, 0);   oled.print(NODE_ID);
  oled.setCursor(98, 0);  oled.print(mqtt.connected() ? "MQTT" : (WiFi.status() == WL_CONNECTED ? "WiFi" : "----"));
  oled.setCursor(0, 12);  oled.printf("DT    : %.2f W", powerW[0]);
  oled.setCursor(0, 22);  oled.printf("Meters: %.2f W", metersW);
  oled.setTextSize(2);
  oled.setCursor(0, 34);
  if (powerW[0] < MIN_TRANSFORMER_W) oled.print("  --  ");
  else oled.printf("%5.1f%%", imbalancePct);
  oled.setTextSize(1);
  oled.setCursor(0, 55);
  if (isolated)          oled.print("HOOK LINE ISOLATED");
  else if (alertActive)  oled.print(acknowledged ? "ALERT (acknowledged)" : "ALERT: check hook");
  else if (streak > 0)   oled.print("imbalance > 8%");
  else                   oled.print("normal");
  oled.display();
}

// ---------------------------------------------------------------- one reading
void sample() {
  float dt = lastSampleMs ? (millis() - lastSampleMs) / 1000.0f : SAMPLE_MS / 1000.0f;
  lastSampleMs = millis();

  for (int i = 0; i < 4; i++) {
    powerW[i] = inaOk[i] ? ina[i].getPower_mW() / 1000.0f : 0.0f;
    if (powerW[i] < 0) powerW[i] = 0;
  }
  metersW = powerW[1] + powerW[2] + powerW[3];
  imbalancePct = powerW[0] >= MIN_TRANSFORMER_W ? (powerW[0] - metersW) / powerW[0] * 100.0f : 0.0f;
  energyDtWh += powerW[0] * dt / 3600.0f;

  // theft rule: N readings in a row above the limit
  if (imbalancePct > IMBALANCE_ALERT_PCT) streak++;
  else { streak = 0; if (alertActive) { alertActive = false; acknowledged = false; publishStatus("cleared"); } }

  if (streak == ALERT_READINGS && !alertActive) {
    alertActive = true; acknowledged = false;
    JsonDocument a;
    a["node"] = NODE_ID; a["ts"] = nowEpoch(); a["imbalance_pct"] = imbalancePct;
    a["p_dt_w"] = powerW[0]; a["p_meters_sum_w"] = metersW;
    char buf[200]; size_t n = serializeJson(a, buf);
    if (mqtt.connected()) mqtt.publish(topicAlert.c_str(), (const uint8_t*)buf, n, false);
    beep(150); delay(80); beep(150); delay(80); beep(300);
    Serial.println("[alert] imbalance alert raised");
  } else if (alertActive && !acknowledged) {
    beep(60);                                   // short chirp every 2 s until acknowledged
  }

  // energy message (the server stores it and draws the live chart)
  JsonDocument d;
  d["node"] = NODE_ID;
  d["ts"] = nowEpoch();
  d["p_dt_w"] = powerW[0];
  JsonArray m = d["p_meters_w"].to<JsonArray>();
  m.add(powerW[1]); m.add(powerW[2]); m.add(powerW[3]);
  d["imbalance_pct"] = imbalancePct;
  d["e_dt_wh"] = energyDtWh;
  d["isolated"] = isolated;
  char buf[256];
  size_t n = serializeJson(d, buf);
  if (mqtt.connected()) mqtt.publish(topicEnergy.c_str(), (const uint8_t*)buf, n, false);

  Serial.printf("DT %.3f W | H1 %.3f H2 %.3f H3 %.3f | imbalance %5.1f%% | streak %d%s\n",
                powerW[0], powerW[1], powerW[2], powerW[3], imbalancePct, streak, isolated ? " | ISOLATED" : "");
  drawOled();
}

// ---------------------------------------------------------------- setup / loop
void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\nGridSentinel node starting");

  pinMode(PIN_BUZZER, OUTPUT); digitalWrite(PIN_BUZZER, LOW);
  pinMode(PIN_RELAY, OUTPUT);  relayWrite(false);          // hook line connected (NC) at start

  Wire.begin(PIN_SDA, PIN_SCL);
  for (int i = 0; i < 4; i++) {
    inaOk[i] = ina[i].begin(&Wire);
    if (inaOk[i]) ina[i].setCalibration_16V_400mA();       // fine resolution for small 12 V loads
    Serial.printf("INA219 %-11s %s\n", INA_NAME[i], inaOk[i] ? "ok" : "NOT FOUND: check wiring and A0/A1 pads");
  }
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, ADDR_OLED);
  Serial.printf("OLED %s\n", oledOk ? "ok" : "NOT FOUND: try ADDR_OLED 0x3D");
  if (oledOk) {
    oled.clearDisplay(); oled.setTextColor(SSD1306_WHITE);
    oled.setTextSize(2); oled.setCursor(0, 8);  oled.print("Grid");
    oled.setCursor(0, 28); oled.print("Sentinel");
    oled.setTextSize(1); oled.setCursor(0, 52); oled.print("starting...");
    oled.display();
  }

  String base = String("gs/node/") + NODE_ID;
  topicEnergy = base + "/energy"; topicAlert = base + "/alert";
  topicCmd = base + "/cmd";       topicStatus = base + "/status";
  mqtt.setServer(MQTT_HOST, MQTT_PORT);
  mqtt.setCallback(onMessage);
  mqtt.setBufferSize(512);

  configTime(TZ_OFFSET_S, 0, NTP_SERVER);
  keepWifi();
  beep(80);                                                 // "I'm alive"
}

void loop() {
  keepWifi();
  keepMqtt();
  mqtt.loop();
  if (millis() - lastSampleMs >= SAMPLE_MS || lastSampleMs == 0) sample();
}
