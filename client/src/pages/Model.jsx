import { useApi } from "../api/useApi.js";
import { Card, Kpi, Status } from "../components/ui.jsx";

const LABEL = (k) => k.replaceAll("_", " ");

export default function Model() {
  const { data: m, loading, error } = useApi("/metrics");
  const hv = m?.hit_model_valid ?? {};
  const lr = m?.logreg_baseline_valid ?? {};
  const am = m?.amount_model_valid ?? {};
  return (
    <>
      <h1>Model quality <span className="muted">held-out months from {m?.split_month}</span></h1>
      <Status loading={loading} error={error}>
        {m && (
          <>
            <div className="kpis">
              <Kpi label="Hit rate if picked at random" value={`${((m.random_baseline_hit_rate ?? 0) * 100).toFixed(1)}%`} />
              <Kpi label="Hit rate, top 10% of our list" value={`${((hv.precision_at_top10pct ?? 0) * 100).toFixed(1)}%`} tone="accent" hint={`lift ${hv.lift_at_top10pct}×`} />
              <Kpi label="PR-AUC" value={hv.pr_auc ?? "–"} hint={`logistic baseline ${lr.pr_auc ?? "–"}`} />
              <Kpi label="Amount error (RMSLE)" value={am.rmsle ?? "–"} hint={`median baseline ${m.amount_median_baseline_rmsle ?? "–"}`} />
            </div>
            <Card title="What drives the theft model (share of gain)">
              <table><tbody>
                {Object.entries(m.feature_importance_gain).slice(0, 12).map(([k, v]) => (
                  <tr key={k}><td>{LABEL(k)}</td><td style={{ width: "60%" }}><div className="bar" style={{ width: `${v * 100 * 3}%` }} /></td><td>{(v * 100).toFixed(1)}%</td></tr>
                ))}
              </tbody></table>
            </Card>
            <Card title="Raw metrics"><pre className="pre">{JSON.stringify({ hit_model_valid: hv, logreg_baseline_valid: lr, amount_model_valid: am }, null, 2)}</pre></Card>
          </>
        )}
      </Status>
    </>
  );
}
