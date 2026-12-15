"""GridSentinel ML service (FastAPI).

    uvicorn gridsentinel.api.main:app --port 8000 --reload      (run from ml/ with src on PYTHONPATH)

Endpoints are read-only over the artefacts made by scripts/train.py, plus /plan.
"""
from __future__ import annotations

import math
from typing import Any

import joblib
import pandas as pd
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from gridsentinel import config
from gridsentinel.audit.energy_audit import system_summary
from gridsentinel.pipeline import BUNDLE
from gridsentinel.prioritise.planner import build_plan

app = FastAPI(title="GridSentinel ML service", version="1.0.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])

STATE: dict[str, Any] = {}


def _clean(v):
    if isinstance(v, float) and (math.isnan(v) or math.isinf(v)):
        return None
    return v


def records(df: pd.DataFrame) -> list[dict]:
    return [{k: _clean(v) for k, v in r.items()} for r in df.to_dict(orient="records")]


def load_state() -> None:
    p = config.PROCESSED_DIR
    STATE.clear()
    try:
        STATE["bundle"] = joblib.load(config.MODELS_DIR / BUNDLE)
        STATE["scores"] = pd.read_parquet(p / "scores.parquet")
        STATE["features"] = pd.read_parquet(p / "features.parquet")
        STATE["feeders"] = pd.read_parquet(p / "feeder_audit.parquet")
        STATE["scores"]["reasons"] = STATE["scores"]["reasons"].apply(
            lambda r: [dict(x) for x in r] if r is not None else [])
    except FileNotFoundError as e:
        STATE["error"] = f"Artefacts missing ({e.filename}). Run: python scripts/train.py"


@app.on_event("startup")
def _startup():
    load_state()


def need():
    if "error" in STATE or "scores" not in STATE:
        raise HTTPException(503, STATE.get("error", "Models not loaded. Run scripts/train.py"))


def pick_month(month: str | None) -> str:
    months = sorted(STATE["scores"]["month"].unique())
    if month is None:
        return months[-1]
    if month not in months:
        raise HTTPException(404, f"Unknown month {month}. Available: {months}")
    return month


@app.get("/health")
def health():
    ok = "scores" in STATE
    return {"status": "ok" if ok else "no-models", "model_version": STATE.get("bundle", {}).get("version"),
            "detail": STATE.get("error")}


@app.post("/reload")
def reload():
    load_state()
    return health()


@app.get("/months")
def months():
    need()
    return sorted(STATE["scores"]["month"].unique())


@app.get("/metrics")
def metrics():
    need()
    return STATE["bundle"]["metrics"]


@app.get("/summary")
def summary(month: str | None = None):
    need()
    month = pick_month(month)
    fe = STATE["feeders"]
    s = system_summary(fe, month)
    trend = [system_summary(fe, m) for m in sorted(fe["month"].unique())]
    sc = STATE["scores"][STATE["scores"]["month"] == month]
    s.update({
        "feeders": int(fe[fe["month"] == month]["feeder_id"].nunique()),
        "areas": int(sc["area_id"].nunique()),
        "high_risk_areas": int((sc["p_hit"] >= 0.5).sum()),
        "trend": [{"month": t["month"], "atc_loss_pct": t["atc_loss_pct"],
                   "billing_efficiency": t["billing_efficiency"],
                   "collection_efficiency": t["collection_efficiency"]} for t in trend],
        "model_version": STATE["bundle"]["version"],
    })
    return s


@app.get("/feeders")
def feeders(month: str | None = None, limit: int = Query(50, le=1000)):
    need()
    month = pick_month(month)
    fe = STATE["feeders"]
    df = fe[fe["month"] == month].sort_values("atc_pct", ascending=False).head(limit)
    cols = ["feeder_id", "area_id", "month", "input_kwh", "billed_kwh", "be", "ce", "atc_pct",
            "unbilled_kwh", "rank_in_month", "atc_change_3m"]
    return records(df[cols].round(4))


@app.get("/feeders/{feeder_id}")
def feeder_history(feeder_id: str):
    need()
    fe = STATE["feeders"]
    df = fe[fe["feeder_id"] == feeder_id].sort_values("month")
    if df.empty:
        raise HTTPException(404, "Unknown feeder")
    return records(df.round(4))


@app.get("/areas")
def areas(month: str | None = None, limit: int = Query(100, le=2000)):
    need()
    month = pick_month(month)
    sc = STATE["scores"]
    df = sc[sc["month"] == month].sort_values("p_hit", ascending=False).head(limit)
    return records(df.drop(columns=["n_hits", "amount"]).round(4))


@app.get("/areas/{area_id}")
def area_detail(area_id: str, month: str | None = None):
    need()
    month = pick_month(month)
    sc, ft = STATE["scores"], STATE["features"]
    row = sc[(sc["area_id"] == area_id) & (sc["month"] == month)]
    if row.empty:
        raise HTTPException(404, "Unknown area or month")
    hist = ft[ft["area_id"] == area_id].sort_values("month")[
        ["month", "atc_pct", "be", "ce", "zero_bill_share", "flat_bill_share", "avg_kwh_per_consumer",
         "n_inspections", "n_hits", "assessment_amount"]]
    feats = ft[(ft["area_id"] == area_id) & (ft["month"] == month)][STATE["bundle"]["features"]]
    return {"score": records(row.round(4))[0], "history": records(hist.round(4)),
            "features": records(feats.round(4))[0] if len(feats) else {}}


class PlanRequest(BaseModel):
    month: str | None = None
    budget: int = Field(25, ge=0, le=5000, description="number of inspections available")
    cost_per_inspection: float = Field(1500, ge=0)
    realisation_rate: float = Field(0.6, ge=0, le=1, description="share of assessment actually recovered")
    max_consecutive: int = Field(2, ge=0, le=12, description="skip areas inspected in each of the last N months")


@app.post("/plan")
def plan(req: PlanRequest):
    need()
    month = pick_month(req.month)
    return build_plan(STATE["scores"], month, req.budget, req.cost_per_inspection,
                      req.realisation_rate, req.max_consecutive, history=STATE["features"])


class PredictRequest(BaseModel):
    rows: list[dict] = Field(..., description="feature rows, same names as /metrics feature list")


@app.post("/predict")
def predict(req: PredictRequest):
    need()
    b = STATE["bundle"]
    df = pd.DataFrame(req.rows).reindex(columns=b["features"]).astype(float)
    out = b["amount"].predict(df)
    out.insert(0, "p_hit", b["hit"].predict_proba(df))
    return records(out.round(4))
