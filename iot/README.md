# GridSentinel IoT node: ESP32 Arduino code + connection diagrams

Team HacknoTricks · Odisha Energy Innovation Hackathon 2027 · PS-03

A 12 V DC tabletop model of **one transformer feeding three houses**. The ESP32 compares the power
leaving the "transformer" with the sum of the three house meters. When a hidden **hook** wire lets
current skip House 3's meter, the gap jumps above 8 %, the buzzer beeps, the OLED says
`ALERT: check hook`, and an alert goes to the GridSentinel dashboard over Wi-Fi (MQTT).

> **Safety:** 12 V DC adapter only. Never connect any part of this rig to 230 V mains, a meter or a pole.

## What's in this folder

| Path | What it is |
|---|---|
| `GridSentinel_Node/GridSentinel_Node.ino` | Main sketch (open this in the Arduino IDE) |
| `GridSentinel_Node/config.h` | Pins, I2C addresses, alert rule, timing |
| `GridSentinel_Node/secrets.example.h` | Copy to `secrets.h` and put your Wi-Fi + laptop IP |
| `tools/I2C_Scanner/I2C_Scanner.ino` | Upload first: checks that all 5 I2C devices are seen |
| `platformio.ini` | Optional: build with PlatformIO in VS Code |
| `diagrams/` | Connection diagrams (photo version, detailed version, OLED screens, architecture) |

## Parts

| # | Part | Qty |
|---|---|---|
| 1 | ESP32 DevKit 38-pin (USB-C) | 1 (+1 spare) |
| 2 | INA219 current/power sensor | 4 (+1 spare) |
| 3 | 0.96" OLED, I2C (SSD1306) | 1 |
| 4 | 12 V 2 A adapter | 1 |
| 5 | DC jack → screw terminal adapter | 1 |
| 6 | Buck converter 9–36 V → 5 V (screw terminals) | 1 |
| 7 | 12 V LED modules (house loads) | 6 (2 per house) |
| 8 | Latching push-button switches | 4 (3 houses + 1 hook) |
| 9 | 5 V 1-channel relay module | 1 |
| 10 | Active buzzer (bare, 5 V) | 1 |
| 11 | NPN transistor BC547 or 2N2222 + 1 kΩ resistor (buzzer driver) | 1 + 1 |
| 12 | Breadboard 830 points | 2 |
| 13 | Jumper wires M-F and M-M | 1 set each |
| 14 | USB-C data cable | 1 |

## Connections

See `diagrams/GridSentinel_IoT_Connections_Photos.png` (made from our part photos).

### Signal side (ESP32)

| ESP32 pin | Goes to |
|---|---|
| **3V3** | VCC of all 4 INA219 + OLED VCC |
| **GND** | GND of all 4 INA219 + OLED GND + buck GND + relay GND + transistor emitter |
| **G21 (SDA)** | SDA of all 4 INA219 + OLED SDA |
| **G22 (SCL)** | SCL of all 4 INA219 + OLED SCL |
| **G25** | 1 kΩ resistor → NPN **base** (buzzer driver) |
| **G26** | Relay **IN** |
| **VIN (5V)** | Buck converter **5 V out** (+ relay VCC + buzzer +) |

Buzzer driver: buzzer **+** → 5 V · buzzer **−** → NPN **collector** · NPN **emitter** → GND.

### INA219 addresses (solder bridges on the A0/A1 pads)

| Board | Role | Bridge | Address |
|---|---|---|---|
| INA219 #0 | Transformer meter | none | 0x40 |
| INA219 #1 | House 1 meter | A0 | 0x41 |
| INA219 #2 | House 2 meter | A1 | 0x44 |
| INA219 #3 | House 3 meter | A0 + A1 | 0x45 |

### 12 V power side

1. Adapter → DC jack adapter. Its **+** and **−** screws feed the buck converter IN and the rig.
2. **+12 V → INA219 #0 Vin+**. **INA219 #0 Vin− → the 12 V "feeder line"**.
3. For each house *n*: feeder line → **INA219 #n Vin+** → **Vin−** → house switch → LED module **+**;
   LED module **−** → GND.
4. **Hook:** feeder line → hook switch → relay **COM** → relay **NC** → House 3 LED module **+**.
   This path skips INA219 #3.
5. All GNDs are common (adapter −, buck GND, ESP32 GND, INA219 GND, LED −, relay GND).

**Set the buck converter to 5.0 V with a multimeter before connecting the ESP32.**

## Install and upload (Arduino IDE 2.x)

1. **Board support:** File → Preferences → Additional boards URL:
   `https://espressif.github.io/arduino-esp32/package_esp32_index.json` → Tools → Board → Boards
   Manager → install **esp32 by Espressif Systems**. Select **ESP32 Dev Module**.
2. **Libraries** (Tools → Manage Libraries): `Adafruit INA219`, `Adafruit SSD1306`,
   `Adafruit GFX Library`, `PubSubClient` (Nick O'Leary), `ArduinoJson` (v7).
3. **Check the wiring:** open `tools/I2C_Scanner`, upload, open Serial Monitor at 115200.
   You should see `0x3C 0x40 0x41 0x44 0x45`.
4. **Wi-Fi:** copy `secrets.example.h` to `secrets.h` and fill in Wi-Fi name, password and the
   laptop's IP (the laptop runs Mosquitto: `docker compose up -d mosquitto` in the main project).
5. Open `GridSentinel_Node/GridSentinel_Node.ino` → Upload → Serial Monitor (115200). You should see
   `INA219 Transformer ok …`, `[mqtt] connected`, then one line every 2 s.
   If upload stalls at "Connecting…", hold the **BOOT** button for a second.

## Demo script

1. All three house switches on, hook off → OLED shows ~2–4 % (only wiring loss) and `normal`.
2. Switch **House 3 off**, then switch the **hook on**: House 3's lights stay on, but its meter reads 0.
3. After 3 readings (~6 s): buzzer beeps, OLED `ALERT: check hook`, dashboard Live IoT page pops an alert.
4. Officer acknowledges on the dashboard (buzzer stops) and may **isolate** the hook line (relay).

## MQTT topics

| Topic | Direction | Payload |
|---|---|---|
| `gs/node/<id>/energy` | node → server, every 2 s | `{"node","ts","p_dt_w","p_meters_w":[h1,h2,h3],"imbalance_pct","e_dt_wh","isolated"}` |
| `gs/node/<id>/alert` | node → server | `{"node","ts","imbalance_pct","p_dt_w","p_meters_sum_w"}` |
| `gs/node/<id>/status` | node → server (retained) | `online / offline / isolated / restored / acknowledged / cleared` |
| `gs/node/<id>/cmd` | server → node | `{"cmd":"isolate" \| "restore" \| "ack" \| "ping"}` |

Test without the dashboard:

```bash
mosquitto_sub -h localhost -t 'gs/node/#' -v
mosquitto_pub -h localhost -t gs/node/DT-BBSR-01/cmd -m '{"cmd":"ack"}'
mosquitto_pub -h localhost -t gs/node/DT-BBSR-01/cmd -m '{"cmd":"isolate"}'
```

**Dashboard integration (built in):** the GridSentinel server subscribes to these topics
(`server/src/services/mqttBridge.js`) and the **Live IoT** page shows each node, a live chart,
where the power goes (transformer, each house, unmetered), and alerts. From the page:
**Acknowledge** (any officer) stops the buzzer; **Isolate / Restore hook line** (manager only,
enabled during an alert) sends `{"cmd":"isolate"}` / `{"cmd":"restore"}`. Every command is
written to the audit log. API: `GET /api/iot/nodes`, `POST /api/iot/nodes/:id/cmd`.

## Troubleshooting

| Problem | Fix |
|---|---|
| `INA219 … NOT FOUND` | Check SDA/SCL/3V3/GND; check the A0/A1 bridges; run the I2C scanner |
| `OLED NOT FOUND` | Set `ADDR_OLED 0x3D` in `config.h`; some OLEDs swap VCC and GND pins |
| `[mqtt] failed, state -2` | Wrong `MQTT_HOST`, different Wi-Fi, or firewall blocking port 1883 |
| Relay works backwards | Set `RELAY_ACTIVE_LOW false` in `config.h` |
| Relay never clicks | Some 5 V modules need more than the ESP32's 3.3 V on IN: use a 3.3 V-compatible module or drive IN through an NPN |
| Imbalance shows a few % with no hook | Normal: wiring and sensor tolerance. The alert limit is 8 % |
| Readings jump around | Shorter wires, common GND, and keep the 12 V and I2C wires apart |

## Notes on the diagrams

* `GridSentinel_IoT_Connections_Photos.png` matches these parts and this code (bare buzzer with NPN
  driver, buck converter with screw terminals).
* `GridSentinel_IoT_Wiring_Detailed.png` is an earlier illustrated version: it shows an LM2596 and a
  buzzer *module*. The pins and logic are the same; with a bare buzzer use the NPN driver above.

The code was checked for compile errors on a PC but has not yet been run on the hardware: test each
step with the I2C scanner and Serial Monitor before the demo.
