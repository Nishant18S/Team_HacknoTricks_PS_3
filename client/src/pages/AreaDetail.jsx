import { useState } from "react";
import { useParams } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { api, fmt } from "../api/client.js";
import { useApi } from "../api/useApi.js";
import { Card, Kpi, Reasons, Status } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";

export default function AreaDetail() {
  const { id } = useParams();
  const { month } = useApp();
  const { data, loading, error, reload } = useApi(month ? `/areas/${id}?month=${month}` : null, [id, month]);
  const [form, setForm] = useState({ found: false, assessmentAmount: 0, notes: "" });
  const [msg, setMsg] = useState("");

  const record = async (e) => {
    e.preventDefault();
    try {
      await api("/inspections", { method: "POST", body: { area_id: id, month, ...form, assessmentAmount: Number(form.assessmentAmount) } });
      setMsg("Inspection recorded. It will be used at the next retraining.");
      setForm({ found: false, assessmentAmount: 0, notes: "" });
      reload();
    } catch (err) { setMsg(err.message); }
  };

  const sc = data?.score;
  return (
    <>
      <h1>Area {id} <span className="muted">{month}</span></h1>
      <Status loading={loading} error={error}>
        {sc && (
          <>
            <div className="kpis">
              <Kpi label="Chance an inspection finds theft" value={`${(sc.p_hit * 100).toFixed(0)}%`} tone="accent" />
              <Kpi label="Likely assessment" value={fmt.rs(sc.amount_p50)} hint={`range ${fmt.rs(sc.amount_p10)} – ${fmt.rs(sc.amount_p90)}`} />
              <Kpi label="Unusual-pattern score" value={fmt.num(sc.anomaly_score, 2)} />
              <Kpi label="Last month AT&C" value={fmt.pct(sc.atc_lag1)} />
            </div>
            <div className="grid2">
              <Card title="Why this area is flagged"><Reasons reasons={sc.reasons} /></Card>
              <Card title="Record an inspection result">
                <form className="form" onSubmit={record}>
                  <label className="check"><input type="checkbox" checked={form.found} onChange={(e) => setForm({ ...form, found: e.target.checked })} /> Theft / irregularity found</label>
                  <label>Assessment amount (₹)<input type="number" min="0" value={form.assessmentAmount} onChange={(e) => setForm({ ...form, assessmentAmount: e.target.value })} /></label>
                  <label>Notes<textarea maxLength={1000} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} /></label>
                  <button className="btn">Save result</button>
                  {msg && <div className="muted small">{msg}</div>}
                </form>
              </Card>
            </div>
            <Card title="AT&C loss and billing history">
              <ResponsiveContainer width="100%" height={230}>
                <LineChart data={data.history} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#e7e9ef" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} unit="%" />
                  <Tooltip formatter={(v) => `${Number(v).toFixed(1)}%`} />
                  <Line dataKey="atc_pct" name="AT&C loss" stroke="#c2410c" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </Card>
            <Card title="Recorded inspections">
              {data.inspections?.length ? (
                <table>
                  <thead><tr><th>Date</th><th>Month</th><th>Found</th><th>Amount</th><th>Notes</th></tr></thead>
                  <tbody>{data.inspections.map((i) => (
                    <tr key={i._id}><td>{new Date(i.createdAt).toLocaleDateString("en-IN")}</td><td>{i.month}</td>
                      <td>{i.found ? "Yes" : "No"}</td><td>{fmt.rs(i.assessmentAmount)}</td><td>{i.notes}</td></tr>))}
                  </tbody>
                </table>
              ) : <p className="muted">None recorded in the app yet.</p>}
            </Card>
          </>
        )}
      </Status>
    </>
  );
}
