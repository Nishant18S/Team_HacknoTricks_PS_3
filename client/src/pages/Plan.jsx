import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, fmt } from "../api/client.js";
import { Card, Kpi, Reasons, RiskBadge, Status } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";

export default function Plan() {
  const { month, user } = useApp();
  const [p, setP] = useState({ budget: 25, cost_per_inspection: 1500, realisation_rate: 0.6, max_consecutive: 2 });
  const [res, setRes] = useState({ data: null, loading: false, error: null });
  const [saved, setSaved] = useState("");

  useEffect(() => {
    if (!month) return;
    const t = setTimeout(async () => {
      setRes((r) => ({ ...r, loading: true, error: null }));
      try { setRes({ data: await api("/plans", { method: "POST", body: { ...p, month } }), loading: false, error: null }); }
      catch (error) { setRes({ data: null, loading: false, error }); }
    }, 250);
    return () => clearTimeout(t);
  }, [p, month]);

  const save = async () => {
    const plan = await api("/plans", { method: "POST", body: { ...p, month, save: true } });
    setSaved(`Plan saved (${plan.items.length} visits).`);
  };

  const set = (k) => (e) => setP({ ...p, [k]: Number(e.target.value) });
  const s = res.data?.summary;

  return (
    <>
      <h1>Inspection plan <span className="muted">{month}</span></h1>
      <Card title="Budget and rules">
        <div className="controls">
          <label>Inspections available: <strong>{p.budget}</strong>
            <input type="range" min="1" max="150" value={p.budget} onChange={set("budget")} /></label>
          <label>Cost per inspection (₹)<input type="number" min="0" value={p.cost_per_inspection} onChange={set("cost_per_inspection")} /></label>
          <label>Share of assessment recovered<input type="number" min="0" max="1" step="0.05" value={p.realisation_rate} onChange={set("realisation_rate")} /></label>
          <label>Skip areas inspected in each of last N months<input type="number" min="0" max="12" value={p.max_consecutive} onChange={set("max_consecutive")} /></label>
        </div>
      </Card>
      <Status loading={res.loading && !res.data} error={res.error}>
        {s && (
          <div className="kpis">
            <Kpi label="Expected recovery" value={fmt.rs(s.expected_recovery)} tone="accent" />
            <Kpi label="If areas were picked at random" value={fmt.rs(s.random_selection_recovery)} />
            <Kpi label="Uplift vs random" value={s.uplift_vs_random ? `${s.uplift_vs_random}×` : "–"} />
            <Kpi label="Expected finds" value={s.expected_hits} hint={`${s.visits} visits`} />
            <Kpi label="Areas skipped for fairness" value={s.areas_skipped_for_fairness} />
          </div>
        )}
        <Card title="Ranked list" actions={["manager", "admin"].includes(user.role) &&
          <div className="row">{saved && <span className="ok small">{saved}</span>}<button className="btn small" onClick={save}>Save plan</button></div>}>
          <table>
            <thead><tr><th>#</th><th>Area</th><th>Chance</th><th>Likely amount</th><th>Expected value</th><th>Why</th></tr></thead>
            <tbody>
              {(res.data?.items ?? []).map((i) => (
                <tr key={i.area_id}>
                  <td>{i.rank}</td>
                  <td><Link to={`/areas/${i.area_id}`}>{i.area_id}</Link></td>
                  <td><RiskBadge p={i.p_hit} /></td>
                  <td>{fmt.rs(i.amount_p50)}</td>
                  <td>{fmt.rs(i.expected_value)}</td>
                  <td><Reasons reasons={i.reasons} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted small">The list ranks areas, not people. Officers decide whether and how to inspect.</p>
        </Card>
      </Status>
    </>
  );
}
