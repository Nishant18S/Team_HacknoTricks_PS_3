export function Kpi({ label, value, hint, tone }) {
  return (
    <div className={`kpi ${tone ?? ""}`}>
      <div className="kpi-label">{label}</div>
      <div className="kpi-value">{value}</div>
      {hint && <div className="kpi-hint">{hint}</div>}
    </div>
  );
}

export function Card({ title, actions, children, className = "" }) {
  return (
    <section className={`card ${className}`}>
      {(title || actions) && (
        <header className="card-head">
          {title && <h2>{title}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

export function Status({ loading, error, children }) {
  if (loading) return <div className="muted pad">Loading…</div>;
  if (error) return <div className="error pad">{error.message}</div>;
  return children;
}

export function RiskBadge({ p }) {
  const tone = p >= 0.5 ? "high" : p >= 0.25 ? "mid" : "low";
  return <span className={`badge ${tone}`}>{(p * 100).toFixed(0)}%</span>;
}

export function Reasons({ reasons = [] }) {
  if (!reasons.length) return <span className="muted">No strong signal</span>;
  return (
    <ul className="reasons">
      {reasons.map((r) => (
        <li key={r.feature}>
          {r.label}
          {r.value != null && <span className="muted"> ({Number(r.value).toLocaleString("en-IN", { maximumFractionDigits: 3 })})</span>}
        </li>
      ))}
    </ul>
  );
}
