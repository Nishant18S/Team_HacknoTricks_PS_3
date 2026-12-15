import mqtt from "mqtt";
import { env } from "../config/env.js";
import { Alert, Telemetry } from "../models/index.js";

/**
 * Bridge between the ESP32 nodes (MQTT) and the dashboard (Socket.IO + MongoDB).
 *
 * From the node (see iot/README.md):
 *   gs/node/<id>/energy  {"node","ts","p_dt_w","p_meters_w":[h1,h2,h3],"imbalance_pct","e_dt_wh","isolated"}
 *   gs/node/<id>/alert   {"node","ts","imbalance_pct","p_dt_w","p_meters_sum_w"}
 *   gs/node/<id>/status  {"node","event":"online|offline|isolated|restored|acknowledged|cleared|pong",...}  (retained)
 * To the node:
 *   gs/node/<id>/cmd     {"cmd":"isolate"|"restore"|"ack"|"ping"}
 *
 * Socket.IO events for the browser: "telemetry", "alert", "node_status".
 */
const NODE_COMMANDS = ["isolate", "restore", "ack", "ping"];
const OFFLINE_AFTER_MS = 15000;

let client = null;
let ioRef = null;
const nodes = new Map();          // id -> live state shown on the dashboard

function touch(id, patch = {}) {
  const prev = nodes.get(id) ?? { node: id, online: false, isolated: false, alert: false, last: null };
  const next = { ...prev, ...patch, node: id, lastSeen: new Date() };
  nodes.set(id, next);
  ioRef?.emit("node_status", next);
  return next;
}

export function getNodes() {
  const now = Date.now();
  return [...nodes.values()].map((n) => ({
    ...n,
    online: n.online && n.lastSeen && now - new Date(n.lastSeen).getTime() < OFFLINE_AFTER_MS,
  }));
}

export function sendCommand(id, cmd) {
  if (!NODE_COMMANDS.includes(cmd)) throw Object.assign(new Error(`Unknown command ${cmd}`), { status: 400 });
  if (!client?.connected) throw Object.assign(new Error("MQTT broker not connected"), { status: 503 });
  client.publish(`gs/node/${id}/cmd`, JSON.stringify({ cmd }), { qos: 1 });
  return { node: id, cmd, sentAt: new Date() };
}

export function startMqttBridge(io) {
  ioRef = io;
  if (!env.mqttEnabled) {
    console.log("[mqtt] disabled (MQTT_ENABLED=false)");
    return null;
  }
  client = mqtt.connect(env.mqttUrl, { reconnectPeriod: 5000, connectTimeout: 5000, clientId: `gs-server-${process.pid}` });
  const streak = new Map();          // node -> consecutive readings above threshold
  const lastAlertAt = new Map();     // node -> ms, to avoid alert floods
  let warned = false;

  client.on("connect", () => {
    console.log(`[mqtt] connected ${env.mqttUrl}`);
    client.subscribe(["gs/node/+/energy", "gs/node/+/alert", "gs/node/+/status"]);
  });
  client.on("error", (e) => {
    if (!warned) console.warn(`[mqtt] ${e.message}. Live IoT view will be empty until the broker is up.`);
    warned = true;
  });

  // Mark nodes offline when they stop talking (power cut, Wi-Fi lost).
  setInterval(() => {
    const now = Date.now();
    for (const n of nodes.values()) {
      if (n.online && now - new Date(n.lastSeen).getTime() > OFFLINE_AFTER_MS) {
        n.online = false;
        io.emit("node_status", n);
      }
    }
  }, 5000).unref();

  const raise = async (node, pct, source, extra = {}) => {
    const now = Date.now();
    if (now - (lastAlertAt.get(node) ?? 0) < 30000) return;
    lastAlertAt.set(node, now);
    touch(node, { alert: true });
    const alert = new Alert({
      node, imbalance_pct: pct,
      message: `Energy imbalance ${pct.toFixed(1)}% at ${node}: transformer output exceeds the sum of house meters (${source})`,
      ...extra,
    });
    io.emit("alert", { ...alert.toObject(), createdAt: new Date() });   // show it even if the DB is slow
    await alert.save();
  };

  client.on("message", async (topic, buf) => {
    let msg;
    try { msg = JSON.parse(buf.toString()); } catch { return; }
    const node = msg.node ?? topic.split("/")[2];
    try {
      if (topic.endsWith("/energy")) {
        const meters = Array.isArray(msg.p_meters_w) ? msg.p_meters_w.map(Number) : [];
        const sum = meters.reduce((a, b) => a + b, 0);
        const pct = Number.isFinite(msg.imbalance_pct) ? msg.imbalance_pct
          : msg.p_dt_w > 0 ? ((msg.p_dt_w - sum) / msg.p_dt_w) * 100 : 0;
        const doc = { node, ts: msg.ts ? new Date(msg.ts * 1000) : new Date(), p_dt_w: msg.p_dt_w,
          p_meters_w: meters, imbalance_pct: pct, e_dt_wh: msg.e_dt_wh, isolated: !!msg.isolated };
        io.emit("telemetry", doc);
        touch(node, { online: true, isolated: !!msg.isolated, last: doc });
        Telemetry.create(doc).catch(() => {});
        const s = pct > env.imbalanceAlertPct ? (streak.get(node) ?? 0) + 1 : 0;
        streak.set(node, s);
        if (s === 0 && nodes.get(node)?.alert) touch(node, { alert: false });
        if (s >= env.imbalanceAlertReadings) await raise(node, pct, "server rule");
      } else if (topic.endsWith("/alert")) {
        await raise(node, Number(msg.imbalance_pct ?? 0), "device rule");
      } else if (topic.endsWith("/status")) {
        const ev = msg.event ?? "status";
        const patch = { online: ev !== "offline", lastEvent: ev, ip: msg.ip, rssi: msg.rssi };
        if (typeof msg.isolated === "boolean") patch.isolated = msg.isolated;
        if (typeof msg.alert === "boolean") patch.alert = msg.alert;
        touch(node, patch);
      }
    } catch (e) {
      console.error("[mqtt] message error", e.message);
    }
  });
  return client;
}
