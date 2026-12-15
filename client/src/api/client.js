// Tiny fetch wrapper. Cookies carry the session, so no tokens are kept in the browser.
export async function api(path, { method = "GET", body } = {}) {
  const res = await fetch(`/api${path}`, {
    method,
    credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error ?? `Request failed (${res.status})`);
    err.status = res.status;
    err.details = data.details;
    throw err;
  }
  return data;
}

export const fmt = {
  pct: (v, d = 1) => (v == null ? "–" : `${Number(v).toFixed(d)}%`),
  ratio: (v, d = 1) => (v == null ? "–" : `${(Number(v) * 100).toFixed(d)}%`),
  rs: (v) => (v == null ? "–" : `₹${Math.round(Number(v)).toLocaleString("en-IN")}`),
  num: (v, d = 0) => (v == null ? "–" : Number(v).toLocaleString("en-IN", { maximumFractionDigits: d })),
  mwh: (kwh) => (kwh == null ? "–" : `${(Number(kwh) / 1000).toLocaleString("en-IN", { maximumFractionDigits: 1 })} MWh`),
  mu: (kwh) => (kwh == null ? "–" : `${(Number(kwh) / 1e6).toFixed(2)} MU`),
};
