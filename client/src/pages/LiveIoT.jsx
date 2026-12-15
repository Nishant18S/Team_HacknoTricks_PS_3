import { useEffect, useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api } from "../api/client.js";
import { Card, Kpi } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";
import { socket } from "../socket.js";

const LIMIT = 8;
const toPoint = (t) => ({
  time: new Date(t.ts).toLocaleTimeString("en-IN", { hour12: false }),
  node: t.node,
  dt: t.p_dt_w,
  houses: t.p_meters_w ?? [],
  meters: +(t.p_meters_w ?? []).reduce((a, b) => a + b, 0).toFixed(3),
  imbalance: +Number(t.imbalance_pct).toFixed(1),
  isolated: !!t.isolated,
});

function NodeBadge({ n }) {
  const tone = !n.online ? "off" : n.isolated ? "iso" : n.alert ? "alert" : "ok";
  const label = { off: "offline", iso: "hook line isolated", alert: "ALERT", ok: "online" }[tone];
  return <span className={`nbadge ${tone}`}>{label}</span>;
}

export default function LiveIoT() {
  const { user } = useApp();
  const canIsolate = ["manager", "admin"].includes(user.role);
  const [points, setPoints] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [nodes, setNodes] = useState({});
  const [selected, setSelected] = useState("");
  const [connected, setConnected] = useState(socket.connected);
  const [msg, setMsg] = useState("");

  useEffect(() => {
    api("/iot/telemetry?limit=180").then((rows) => setPoints(rows.map(toPoint))).catch(() => {});
    api("/iot/alerts").then(setAlerts).catch(() => {});
    api("/iot/nodes").then((ns) => setNodes(Object.fromEntries(ns.map((n) => [n.node, n])))).catch(() => {});
    const onT = (t) => setPoints((p) => [...p, toPoint(t)].slice(-180));
    const onA = (a) => setAlerts((xs) => [a, ...xs].slice(0, 50));
    const onN = (n) => setNodes((m) => ({ ...m, [n.node]: n }));
    const onC = () => setConnected(true);
    const onD = () => setConnected(false);
    socket.on("telemetry", onT); socket.on("alert", onA); socket.on("node_status", onN);
    socket.on("connect", onC); socket.on("disconnect", onD);
    return () => { socket.off("telemetry", onT); socket.off("alert", onA); socket.off("node_status", onN); socket.off("connect", onC); socket.off("disconnect", onD); };
  }, []);

  const nodeIds = Object.keys(nodes).length ? Object.keys(nodes) : [...new Set(points.map((p) => p.node))];
  const node = selected || nodeIds[0] || "";
  const series = useMemo(() => points.filter((p) => p.node === node).slice(-90), [points, node]);
  const last = series[series.length - 1];
  const n = nodes[node] ?? { node, online: !!last, isolated: last?.isolated, alert: false };
  const bars = last ? [
    { name: "Transformer", w: last.dt },
    ...last.houses.map((w, i) => ({ name: `House ${i + 1}`, w })),
    { name: "Unmetered", w: Math.max(0, +(last.dt - last.meters).toFixed(3)) },
  ] : [];

  const command = async (cmd) => {
    setMsg("");
    try {
      await api(`/iot/nodes/${encodeURIComponent(node)}/cmd`, { method: "POST", body: { cmd } });
      setMsg({ isolate: "Isolate command sent. The relay opens the hook line.", restore: "Restore command sent.", ack: "Acknowledged. The buzzer stops.", ping: "Ping sent." }[cmd]);
    } catch (e) { setMsg(e.message); }
  };
  const ack = async (id) => {
    const a = await api(`/iot/alerts/${id}/ack`, { method: "PATCH" });
    setAlerts((xs) => xs.map((x) => (x._id === id ? a : x)));
  };

  return (
    <>
      <div className="row" style={{ justifyContent: "space-between", marginBottom: 12 }}>
        <h1 style={{ margin: 0 }}>Live energy balance <span className={`dot ${connected ? "on" : ""}`} /> <span className="muted small">{connected ? "live" : "offline"}</span></h1>
        <div className="row">
          {nodeIds.length > 1 && (
            <select value={node} onChange={(e) => setSelected(e.target.value)}>{nodeIds.map((id) => <option key={id}>{id}</option>)}</select>
          )}
          {node && <NodeBadge n={n} />}
        </div>
      </div>

      <div className="kpis">
        <Kpi label="Node" value={node || "–"} hint={n.ip ? `${n.ip} · ${n.rssi ?? ""} dBm` : "ESP32 transformer node"} />
        <Kpi label="Transformer output" value={last ? `${last.dt} W` : "–"} />
        <Kpi label="Sum of house meters" value={last ? `${last.meters} W` : "–"} />
        <Kpi label="Imbalance" value={last ? `${last.imbalance}%` : "–"} tone={last?.imbalance > LIMIT ? "danger" : "accent"} hint={`alert above ${LIMIT}% for 3 readings`} />
      </div>

      <div className="grid2" style={{ gridTemplateColumns: "2fr 1fr" }}>
        <Card title="Transformer vs house meters (last 3 minutes)">
          {series.length === 0 && <p className="muted">No readings yet. Power the ESP32 rig, or run <code>npm run simulate</code> in the server folder.</p>}
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={series} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
              <CartesianGrid stroke="#e7e9ef" vertical={false} />
              <XAxis dataKey="time" tick={{ fontSize: 11 }} minTickGap={40} />
              <YAxis yAxisId="w" unit=" W" tick={{ fontSize: 12 }} width={56} />
              <YAxis yAxisId="p" orientation="right" unit="%" tick={{ fontSize: 12 }} width={44} domain={[0, (max) => Math.max(40, Math.ceil(max / 10) * 10)]} />
              <Tooltip /><Legend />
              <ReferenceLine yAxisId="p" y={LIMIT} stroke="#b91c1c" strokeDasharray="4 3" label={{ value: `${LIMIT}% limit`, fontSize: 11, fill: "#b91c1c", position: "insideTopRight" }} />
              <Line yAxisId="w" dataKey="dt" name="Transformer (W)" stroke="#1b2a4a" dot={false} strokeWidth={2} isAnimationActive={false} />
              <Line yAxisId="w" dataKey="meters" name="House meters (W)" stroke="#0f766e" dot={false} strokeWidth={2} isAnimationActive={false} />
              <Line yAxisId="p" dataKey="imbalance" name="Imbalance (%)" stroke="#c2410c" dot={false} strokeWidth={2} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Where the power goes (latest)">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={bars} layout="vertical" margin={{ top: 0, right: 30, left: 10, bottom: 0 }}>
              <XAxis type="number" unit=" W" tick={{ fontSize: 11 }} />
              <YAxis type="category" dataKey="name" tick={{ fontSize: 12 }} width={86} />
              <Tooltip formatter={(v) => `${v} W`} />
              <Bar dataKey="w" radius={[0, 4, 4, 0]} isAnimationActive={false} label={{ position: "right", fontSize: 11, formatter: (v) => v.toFixed(2) }}>
                {bars.map((b) => <Cell key={b.name} fill={b.name === "Unmetered" ? "#c2410c" : b.name === "Transformer" ? "#1b2a4a" : "#0f766e"} />)}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          <div className="iotctl">
            <button className="btn small ghost" onClick={() => command("ping")} disabled={!node}>Ping node</button>
            {canIsolate && (n.isolated
              ? <button className="btn small" onClick={() => command("restore")} disabled={!node}>Restore hook line</button>
              : <button className="btn small danger" onClick={() => command("isolate")} disabled={!node || !n.alert}>Isolate hook line</button>)}
          </div>
          <p className="muted small">{msg || (canIsolate ? "Isolate is enabled only during an alert, after you review it." : "Only a manager can isolate a line.")}</p>
        </Card>
      </div>

      <Card title="Alerts">
        {alerts.length === 0 ? <p className="muted">No alerts.</p> : (
          <table>
            <thead><tr><th>Time</th><th>Node</th><th>Imbalance</th><th>Message</th><th /></tr></thead>
            <tbody>{alerts.map((a) => (
              <tr key={a._id}>
                <td>{new Date(a.createdAt).toLocaleTimeString("en-IN")}</td><td>{a.node}</td>
                <td><b style={{ color: "#b91c1c" }}>{Number(a.imbalance_pct).toFixed(1)}%</b></td><td>{a.message}</td>
                <td>{a.acknowledged ? <span className="muted">acknowledged</span> : <button className="btn small ghost" onClick={() => ack(a._id)}>Acknowledge</button>}</td>
              </tr>))}
            </tbody>
          </table>
        )}
        <p className="muted small">The system never penalises anyone automatically: an officer reviews every alert and decides what to do.</p>
      </Card>
    </>
  );
}
