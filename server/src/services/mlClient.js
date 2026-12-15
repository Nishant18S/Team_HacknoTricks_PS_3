import { env } from "../config/env.js";
import { HttpError } from "../middleware/errors.js";

/** Call the Python ML service. Errors from it are passed on with a clear message. */
export async function ml(path, { method = "GET", body, query } = {}) {
  const url = new URL(path, env.mlUrl);
  Object.entries(query ?? {}).forEach(([k, v]) => v !== undefined && v !== "" && url.searchParams.set(k, v));
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(30000),
    });
  } catch {
    throw new HttpError(503, `ML service not reachable at ${env.mlUrl}. Start it: cd ml && uvicorn ...`);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new HttpError(res.status, data.detail ?? `ML service error ${res.status}`);
  return data;
}
