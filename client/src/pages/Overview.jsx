import { Link } from "react-router-dom";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt } from "../api/client.js";
import { useApi } from "../api/useApi.js";
import { Card, Kpi, Reasons, RiskBadge, Status } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";

export default function Overview() {
  const { month } = useApp();
  const q = month ? `?month=${month}` : "";
  const summary = useApi(month ? `/summary${q}` : null, [month]);
  const areas = useApi(month ? `/areas${q}&limit=8` : null, [month]);
  const s = summary.data;

  return (
    <>
      <h1>Overview <span className="muted">{month}</span></h1>
      <Status loading={summary.loading} error={summary.error}>
        {s && (
          <>
            <div className="kpis">
              <Kpi label="AT&C loss" value={fmt.pct(s.atc_loss_pct, 2)} tone="accent" hint="(1 − BE × CE) × 100" />
              <Kpi label="Billing efficiency" value={fmt.pct(s.billing_efficiency)} />
              <Kpi label="Collection efficiency" value={fmt.pct(s.collection_efficiency)} />
              <Kpi label="Energy input" value={`${fmt.num(s.input_mu, 2)} MU`} hint={`${s.feeders} feeders`} />
              <Kpi label="High-risk areas" value={s.high_risk_areas} hint={`of ${s.areas} areas (≥ 50% chance)`} />
            </div>
            <Card title="AT&C loss by month">
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={s.trend} margin={{ top: 10, right: 20, left: 0, bottom: 0 }}>
                  <CartesianGrid stroke="#e7e9ef" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12 }} />
                  <YAxis tick={{ fontSize: 12 }} unit="%" domain={["auto", "auto"]} />
                  <Tooltip formatter={(v) => `${v}%`} />
                  <Line type="monotone" dataKey="atc_loss_pct" name="AT&C loss" stroke="#c2410c" strokeWidth={2.5} dot={{ r: 3 }} />
                </LineChart>
              </ResponsiveContainer>
            </Card>
          </>
        )}
      </Status>
      <Card title="Areas most likely to yield a find this month" actions={<Link to="/plan" className="btn small">Build plan</Link>}>
        <Status loading={areas.loading} error={areas.error}>
          <table>
            <thead><tr><th>Area</th><th>Chance of find</th><th>Likely amount</th><th>Why flagged</th></tr></thead>
            <tbody>
              {(areas.data ?? []).map((a) => (
                <tr key={a.area_id}>
                  <td><Link to={`/areas/${a.area_id}`}>{a.area_id}</Link></td>
                  <td><RiskBadge p={a.p_hit} /></td>
                  <td>{fmt.rs(a.amount_p50)} <span className="muted small">({fmt.rs(a.amount_p10)}–{fmt.rs(a.amount_p90)})</span></td>
                  <td><Reasons reasons={a.reasons} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </Status>
      </Card>
    </>
  );
}
