/**
 * Pretend to be the ESP32 node (same MQTT topics and messages as iot/GridSentinel_Node).
 * Use it when the hardware is not with you, or as a backup during the live demo.
 *
 *   npm run simulate                 # normal
 *   type  h + Enter                  # toggle the theft "hook" on House 3
 *   type  q + Enter                  # quit
 * Commands from the dashboard (isolate / restore / ack / ping) are obeyed like the real node.
 */
import "dotenv/config";
import mqtt from "mqtt";
import readline from "node:readline";

const url = process.env.MQTT_URL ?? "mqtt://127.0.0.1:1883";
const node = process.env.SIM_NODE ?? "DT-BBSR-01";
const base = `gs/node/${node}`;
const ALERT_PCT = 8, ALERT_READINGS = 3;

let hook = false, isolated = false, alert = false, acknowledged = false, streak = 0, e = 0;

const client = mqtt.connect(url, {
  clientId: `sim-${node}-${process.pid}`,
  will: { topic: `${base}/status`, payload: JSON.stringify({ node, event: "offline" }), qos: 1, retain: true },
});

const status = (event) => client.publish(`${base}/status`,
  JSON.stringify({ node, ts: Math.floor(Date.now() / 1000), event, isolated, alert, ip: "simulator", rssi: -50 }), { qos: 1, retain: true });

client.on("connect", () => {
  console.log(`[sim] connected to ${url} as ${node}. Type h + Enter to toggle the hook, q + Enter to quit.`);
  client.subscribe(`${base}/cmd`);
  status("online");
  setInterval(tick, 2000);
});
client.on("error", (err) => console.error(`[sim] ${err.message}: is Mosquitto running? (docker compose up -d mosquitto)`));

client.on("message", (_t, buf) => {
  let cmd;
  try { cmd = JSON.parse(buf.toString()).cmd; } catch { return; }
  console.log(`[sim] command received: ${cmd}`);
  if (cmd === "isolate") { isolated = true; status("isolated"); }
  if (cmd === "restore") { isolated = false; status("restored"); }
  if (cmd === "ack") { acknowledged = true; status("acknowledged"); }
  if (cmd === "ping") status("pong");
});

function tick() {
  const houses = [0.8, 0.78, hook ? 0 : 0.82].map((p) => +(p * (0.97 + Math.random() * 0.06)).toFixed(3));
  const stolen = hook && !isolated ? 0.8 + Math.random() * 0.06 : 0;   // House 3 runs through the hook
  const sum = houses.reduce((a, b) => a + b, 0);
  const pDt = +((sum + stolen) * 1.03).toFixed(3);                     // ~3 % wiring loss
  const imbalance = +(((pDt - sum) / pDt) * 100).toFixed(2);
  e += (pDt * 2) / 3600;

  if (imbalance > ALERT_PCT) streak++;
  else { streak = 0; if (alert) { alert = false; acknowledged = false; status("cleared"); } }
  if (streak === ALERT_READINGS && !alert) {
    alert = true; acknowledged = false;
    client.publish(`${base}/alert`, JSON.stringify({ node, ts: Math.floor(Date.now() / 1000), imbalance_pct: imbalance, p_dt_w: pDt, p_meters_sum_w: +sum.toFixed(3) }));
    console.log("[sim] *** ALERT: buzzer would beep ***");
  }

  client.publish(`${base}/energy`, JSON.stringify({ node, ts: Math.floor(Date.now() / 1000), p_dt_w: pDt, p_meters_w: houses,
    imbalance_pct: imbalance, e_dt_wh: +e.toFixed(4), isolated }));
  console.log(`[sim] ${hook ? (isolated ? "HOOK (isolated)" : "HOOK ON        ") : "normal         "} DT ${pDt} W | houses ${houses.join(", ")} W | imbalance ${imbalance}%${alert ? (acknowledged ? " | ALERT ack" : " | ALERT") : ""}`);
}

readline.createInterface({ input: process.stdin }).on("line", (l) => {
  if (l.trim() === "h") { hook = !hook; console.log(`[sim] hook ${hook ? "ON (House 3 switched off, powered through the hook)" : "OFF"}`); }
  if (l.trim() === "q") { status("offline"); setTimeout(() => process.exit(0), 300); }
});
