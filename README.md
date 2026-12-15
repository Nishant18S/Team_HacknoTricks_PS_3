# GridSentinel – Team HacknoTricks

AI + IoT platform for **AT&C loss reduction and power-theft inspection targeting**
(Odisha Energy Innovation Hackathon 2027, Problem Statement 03).

It tells a loss-control team **which feeders lose the most energy, where an inspection is most
likely to find theft, how much it is likely to recover, and why** – and shows a live energy-balance
alert from an ESP32 rig.

```
ESP32 + INA219 ──MQTT──► Mosquitto ──► Node/Express API ◄──REST──► Python ML service (FastAPI)
                                          │      ▲                       │
                                    MongoDB      └── React dashboard     └── LightGBM + SHAP models
```

| Folder | What it is | Tech |
|---|---|---|
| `ml/` | Data loading, energy audit, features, models, plan, ML API | Python 3.11, pandas, LightGBM, scikit-learn, SHAP, FastAPI |
| `server/` | Login, roles, plans, inspection logging, IoT bridge, live push | Node 20, Express, MongoDB/Mongoose, MQTT, Socket.IO |
| `client/` | Dashboard | React 18, Vite, Recharts |
| `iot/` | ESP32 node: Arduino code, I2C scanner, connection diagrams | Arduino IDE or PlatformIO |
| `infra/` | Mosquitto config | |
| `data/` | **Local only, git-ignored.** Raw and processed data | |

---

## 1. Install these once

| Tool | Version | Check with |
|---|---|---|
| Python | 3.10 – 3.12 (3.11 recommended) | `python --version` |
| Node.js | 20 LTS or newer | `node -v` |
| Git | any | `git --version` |
| Docker Desktop *(easiest way to get MongoDB + Mosquitto)* | any | `docker --version` |
| VS Code + PlatformIO extension *(only for the ESP32)* | | |

No Docker? Install **MongoDB Community Server** and **Mosquitto** directly instead, or use the
in-memory database option in step 4.

> On Windows use **PowerShell**. Where a command differs, both versions are shown.

## 2. Start MongoDB and the MQTT broker

```bash
cd gridsentinel
docker compose up -d          # starts mongo (27017) and mosquitto (1883)
```

## 3. ML service (terminal 1)

```bash
cd ml
python -m venv .venv
# Windows:        .venv\Scripts\Activate.ps1
# macOS / Linux:  source .venv/bin/activate
pip install -r requirements.txt

# a) No real data yet? Make SAMPLE data (invented – never present its results as real)
python scripts/make_synthetic_data.py

# b) Train: audit -> features -> models -> metrics -> scores   (~10 s)
python scripts/train.py

# c) Run the API
# Windows:        $env:PYTHONPATH="src"; uvicorn gridsentinel.api.main:app --port 8000 --reload
# macOS / Linux:  PYTHONPATH=src uvicorn gridsentinel.api.main:app --port 8000 --reload
```

Check: open http://localhost:8000/health → `"status": "ok"`. API docs: http://localhost:8000/docs

## 4. Node API (terminal 2)

```bash
cd server
npm install
cp .env.example .env          # Windows: copy .env.example .env   – then set JWT_SECRET
npm run dev
```

You should see `[db] connected`, `[mqtt] connected` and `[api] http://localhost:4000/api/health`.
Demo users are created automatically (`SEED_ON_START=true`):

| Role | Email | Password |
|---|---|---|
| Admin | admin@gridsentinel.local | Admin@123 |
| Manager | manager@gridsentinel.local | Manager@123 |
| Officer | officer@gridsentinel.local | Officer@123 |

Change these before showing the app outside the team (`SEED_*_PASSWORD` in `.env`).

**No MongoDB at all?** Run `npm run dev:memory` instead. Data lives in RAM and disappears on restart
(it downloads a MongoDB binary the first time).

## 5. Dashboard (terminal 3)

```bash
cd client
npm install
npm run dev
```

Open **http://localhost:5173** and sign in as the manager.

| Page | What it shows |
|---|---|
| Overview | AT&C, billing and collection efficiency, trend, top-risk areas with reasons |
| Feeder losses | League table of feeders by AT&C, 3-month change, CSV export |
| Inspection plan | Budget slider → ranked list, expected recovery vs random, fairness rule, save plan |
| Area page | Chance of a find, amount range, reasons, history, **record inspection result** |
| Live IoT | Transformer vs meters, imbalance %, alerts (from ESP32 or simulator) |
| Model quality | Hold-out metrics vs baselines, feature importance (manager/admin) |

## 6. Live IoT without hardware (terminal 4)

```bash
cd server
npm run simulate
```

The simulator behaves exactly like the ESP32 code in `iot/`. Open **Live IoT**, then type `h` +
Enter in the simulator to switch the theft hook on: House 3's meter drops to 0 while the transformer
still supplies it, the imbalance jumps to about 35 %, and after 3 readings an alert pops up.
As a manager, press **Isolate hook line**: the imbalance falls back to about 3 %. **Acknowledge**
stops the buzzer. Keep the simulator ready as a backup for the live demo.

## 7. Real ESP32 rig (`iot/` folder)

Everything for the hardware is in **`iot/`**: the Arduino sketch, settings, an I2C scanner,
connection diagrams (built from our part photos) and its own step-by-step `iot/README.md`.

1. Wire the rig as in `iot/diagrams/GridSentinel_IoT_Connections_Photos.png`.
   **12 V DC only. Never connect the rig to 230 V mains.**
2. Upload `iot/tools/I2C_Scanner` and check you see `0x3C 0x40 0x41 0x44 0x45`.
3. Copy `iot/GridSentinel_Node/secrets.example.h` to `secrets.h`; set Wi-Fi and the **laptop's IP**
   (where Mosquitto runs). Laptop and ESP32 on the same Wi-Fi; allow port 1883 in the firewall.
4. Upload `iot/GridSentinel_Node/GridSentinel_Node.ino`. Within seconds the node appears on the
   **Live IoT** page as *online*.

How the IoT part connects to the dashboard:

```
ESP32 ──MQTT──► Mosquitto ──► server/src/services/mqttBridge.js ──Socket.IO──► Live IoT page
  ▲   gs/node/<id>/energy · alert · status                    │
  └──────────────── gs/node/<id>/cmd  ◄── POST /api/iot/nodes/:id/cmd ◄── Acknowledge / Isolate buttons
```

## 8. Use the real (masked) hackathon data

1. Download your problem's files from the applicant portal into `data/raw/`. Keep them **only** on
   approved team machines.
2. Open the data dictionary and edit **`ml/config/columns.yaml`**: right-hand side = real column names.
   If the real data is organised differently (e.g. consumer-level bills, separate inspection files),
   aggregate it to the three tables described there; `ml/src/gridsentinel/ingest/load.py` is the
   place to add that code.
3. `python scripts/train.py` → read the printed metrics; compare with the logistic-regression
   baseline it prints. Keep whichever wins on the held-out months.
4. Restart the ML service (or `POST /reload`).
5. **Hidden test set:** `python scripts/score_hidden.py --history ../data/raw --test ../data/test --out predictions.csv`
   then reshape the CSV to the format in the organisers' Stage 2 Submission Guide.

**Data rules (from the organisers – breaking them means disqualification):** never commit data
(`.gitignore` + the hook below), never paste rows into ChatGPT/Claude or any AI service you do not
run yourselves, show only aggregated results in the deck/video, delete data and trained models by
31 Jan 2027.

```bash
git init && git config core.hooksPath .githooks   # blocks commits of csv/parquet/xlsx/.env/secrets.h
```

## 9. Tests

```bash
cd ml && python -m pytest -q          # AT&C formula + end-to-end training on sample data
cd client && npm run build            # checks the dashboard compiles
```

## 10. How the models work (one screen)

* **Energy audit** – per feeder and area each month: BE = billed/input kWh, CE = collected/billed ₹,
  AT&C = (1 − BE × CE) × 100. Areas are summed first, never averaged.
* **Features** – all lagged by one month (no peeking): AT&C level/trend/gap to median, BE, CE,
  unbilled kWh per consumer, zero/flat bills, consumption change and spread, consumer mix, past
  inspections and hit rate, months since last inspection, last assessment, season, anomaly score.
* **Anomaly score** – Isolation Forest on the consumption profile (fitted on training months).
* **Model A** – LightGBM classifier: chance an inspection finds theft. Isotonic calibration when there
  are ≥ 300 held-out inspected rows.
* **Model B** – three LightGBM quantile models on log(amount): P10 / P50 / P90 assessment.
* **Validation** – last 3 months held out (time split). Metrics: PR-AUC, ROC-AUC, Brier, hit rate in
  top 10% and lift vs random; RMSLE, MAE and P10–P90 coverage for amounts.
* **Reasons** – SHAP TreeExplainer, top 3 positive contributions, in plain words.
* **Plan** – priority = P(hit) × P50 amount × realisation rate ÷ cost per inspection; fill the visit
  budget; skip areas inspected in each of the last N months (fairness).

## 11. Troubleshooting

| Problem | Fix |
|---|---|
| `ML service not reachable` in the dashboard | Terminal 1 must be running uvicorn; check http://localhost:8000/health |
| `Models not loaded. Run scripts/train.py` | Train first; then `POST /reload` or restart uvicorn |
| `cannot connect to MongoDB` | `docker compose up -d mongo`, or `npm run dev:memory` |
| Live IoT says offline / no readings | Mosquitto running? (`docker compose ps`) Simulator or ESP32 publishing? |
| Isolate button greyed out | It works only during an alert and only for managers |
| ESP32 `MQTT failed rc=-2` | Wrong `MQTT_HOST`, different WiFi, or firewall blocking 1883 |
| `INA219 #n NOT FOUND` | Check SDA/SCL, 3.3 V, and the address pads |
| `columns [...] not found` when training | Fix `ml/config/columns.yaml` to match the data dictionary |
| `lightgbm` install fails on Windows | `pip install --upgrade pip` then retry; or use Python 3.11 |

## 12. Licences (for the technical note)

LightGBM (MIT) · scikit-learn (BSD-3) · SHAP (MIT) · pandas/NumPy (BSD-3) · FastAPI (MIT) ·
Express (MIT) · Mongoose (MIT) · Socket.IO (MIT) · MQTT.js (MIT) · React (MIT) · Recharts (MIT) ·
Vite (MIT) · Adafruit INA219/SSD1306/GFX (BSD) · PubSubClient (MIT) · ArduinoJson (MIT).
Fill in exact versions from `pip freeze` and `npm ls` in `docs/technical-note.md`.
"# Team_HacknoTricks_PS_3" 
