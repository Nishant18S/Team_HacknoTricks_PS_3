import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmt } from "../api/client.js";
import { useApi } from "../api/useApi.js";
import { Card, Status } from "../components/ui.jsx";
import { useApp } from "../context/AppContext.jsx";

export default function Feeders() {
  const { month } = useApp();
  const [limit, setLimit] = useState(25);
  const { data, loading, error } = useApi(month ? `/feeders?month=${month}&limit=${limit}` : null, [month, limit]);
  const rows = data ?? [];

  const download = () => {
    const head = ["rank", "feeder_id", "area_id", "input_kwh", "billed_kwh", "be", "ce", "atc_pct"];
    const csv = [head.join(","), ...rows.map((r) => head.map((h) => (h === "rank" ? r.rank_in_month : r[h])).join(","))].join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `feeder_losses_${month}.csv`;
    a.click();
  };

  return (
    <>
      <h1>Feeder loss league table <span className="muted">{month}</span></h1>
      <Card title={`Top ${limit} feeders by AT&C loss`} actions={
        <div className="row">
          <select value={limit} onChange={(e) => setLimit(Number(e.target.value))}>
            {[10, 25, 50, 100].map((n) => <option key={n} value={n}>Top {n}</option>)}
          </select>
          <button className="btn small ghost" onClick={download} disabled={!rows.length}>Export CSV</button>
        </div>}>
        <Status loading={loading} error={error}>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={rows.slice(0, 25)} margin={{ top: 10, right: 10, left: 0, bottom: 30 }}>
              <CartesianGrid stroke="#e7e9ef" vertical={false} />
              <XAxis dataKey="feeder_id" angle={-45} textAnchor="end" tick={{ fontSize: 11 }} interval={0} />
              <YAxis unit="%" tick={{ fontSize: 12 }} />
              <Tooltip formatter={(v) => `${Number(v).toFixed(1)}%`} />
              <Bar dataKey="atc_pct" name="AT&C loss" fill="#1b2a4a" radius={[3, 3, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <table>
            <thead><tr><th>#</th><th>Feeder</th><th>Area</th><th>Input</th><th>Billed</th><th>BE</th><th>CE</th><th>AT&amp;C</th><th>3-month change</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.feeder_id}>
                  <td>{r.rank_in_month}</td><td>{r.feeder_id}</td><td>{r.area_id}</td>
                  <td>{fmt.mwh(r.input_kwh)}</td><td>{fmt.mwh(r.billed_kwh)}</td>
                  <td>{fmt.ratio(r.be)}</td><td>{fmt.ratio(r.ce)}</td>
                  <td><strong>{fmt.pct(r.atc_pct)}</strong></td>
                  <td className={r.atc_change_3m > 0 ? "up" : "down"}>{r.atc_change_3m == null ? "–" : `${r.atc_change_3m > 0 ? "+" : ""}${r.atc_change_3m.toFixed(1)} pts`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Status>
      </Card>
    </>
  );
}
