"""End-to-end: load -> audit -> features -> train -> evaluate -> score -> save artefacts."""
from __future__ import annotations

import json
import time
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from gridsentinel import config
from gridsentinel.audit.energy_audit import feeder_audit
from gridsentinel.explain.shap_reasons import Explainer
from gridsentinel.features.build_features import FEATURES, build_panel
from gridsentinel.ingest.load import data_quality_report, load_all
from gridsentinel.models.amount_model import AmountModel, regression_report
from gridsentinel.models.anomaly import anomaly_scores, fit_anomaly
from gridsentinel.models.hit_model import HitModel, baseline_logreg, classification_report

BUNDLE = "bundle.joblib"


def time_split(panel: pd.DataFrame, valid_months: int):
    months = sorted(panel["month"].unique())
    if len(months) <= valid_months + 1:
        raise ValueError(f"Need more than {valid_months + 1} months of data, got {len(months)}")
    cut = months[-valid_months]
    return panel[panel["month"] < cut], panel[panel["month"] >= cut], cut


def train(raw_dir: Path | None = None, log=print) -> dict:
    config.ensure_dirs()
    t0 = time.time()
    tables = load_all(raw_dir)
    log(f"Loaded: { {k: len(v) for k, v in tables.items()} }")

    fa = feeder_audit(tables["feeder_month"])
    panel = build_panel(tables)
    train_df, valid_df, cut = time_split(panel, config.VALID_MONTHS)
    log(f"Time split: train < {cut} <= valid")

    anom = fit_anomaly(train_df)
    panel["anomaly_score"] = anomaly_scores(anom, panel)
    train_df, valid_df, _ = time_split(panel, config.VALID_MONTHS)

    tr_i, va_i = train_df[train_df["inspected"] == 1], valid_df[valid_df["inspected"] == 1]
    log(f"Inspected rows: train {len(tr_i)}, valid {len(va_i)}; "
        f"hit rate {tr_i['hit'].mean():.3f}")

    # Model A, evaluated on held-out months; calibrator fitted on the same held-out months
    hit = HitModel(FEATURES).fit(tr_i)
    p_raw = hit.clf.predict_proba(va_i[FEATURES])[:, 1]
    base = baseline_logreg(tr_i, FEATURES)
    metrics = {
        "split_month": cut,
        "hit_model_valid": classification_report(va_i["hit"], p_raw),
        "logreg_baseline_valid": classification_report(va_i["hit"], base.predict_proba(va_i[FEATURES])[:, 1]),
        "random_baseline_hit_rate": round(float(va_i["hit"].mean()), 4),
    }

    # Model B
    amt = AmountModel(FEATURES).fit(tr_i)
    va_hits = va_i[(va_i["hit"] == 1) & (va_i["amount"] > 0)]
    if len(va_hits):
        metrics["amount_model_valid"] = regression_report(va_hits["amount"], amt.predict(va_hits))
        med = tr_i.loc[tr_i["amount"] > 0, "amount"].median()
        metrics["amount_median_baseline_rmsle"] = round(float(
            np.sqrt(np.mean((np.log1p(med) - np.log1p(va_hits["amount"])) ** 2))), 4)

    # Final models: refit on all inspected rows, calibrate on the last months
    all_i = panel[panel["inspected"] == 1]
    hit_final = HitModel(FEATURES).fit(all_i[all_i["month"] < cut], all_i[all_i["month"] >= cut])
    hit_final.clf.fit(all_i[FEATURES], all_i["hit"])
    amt_final = AmountModel(FEATURES).fit(all_i)
    explainer = Explainer(hit_final.clf, FEATURES)

    # Score every area-month
    scores = panel[["area_id", "month", "n_inspections", "n_hits", "amount"]].copy()
    scores["p_hit"] = hit_final.predict_proba(panel)
    scores = scores.join(amt_final.predict(panel))
    scores["anomaly_score"] = panel["anomaly_score"].round(4)
    scores["reasons"] = explainer.top_reasons(panel)
    scores["atc_lag1"] = panel["atc_lag1"]

    imp = pd.Series(hit_final.clf.booster_.feature_importance("gain"), index=FEATURES)
    metrics["feature_importance_gain"] = (imp / imp.sum()).sort_values(ascending=False).round(4).to_dict()
    metrics["data_quality"] = data_quality_report(tables)
    metrics["trained_seconds"] = round(time.time() - t0, 1)

    joblib.dump({"hit": hit_final, "amount": amt_final, "anomaly": anom, "features": FEATURES,
                 "metrics": metrics, "version": time.strftime("%Y%m%d-%H%M%S")},
                config.MODELS_DIR / BUNDLE)
    panel.to_parquet(config.PROCESSED_DIR / "features.parquet", index=False)
    fa.to_parquet(config.PROCESSED_DIR / "feeder_audit.parquet", index=False)
    scores.to_parquet(config.PROCESSED_DIR / "scores.parquet", index=False)
    with open(config.MODELS_DIR / "metrics.json", "w", encoding="utf-8") as fh:
        json.dump(metrics, fh, indent=2, default=str)
    log(f"Saved models to {config.MODELS_DIR} and tables to {config.PROCESSED_DIR}")
    return metrics


def score_new(raw_dirs: list[Path], months: list[str] | None = None) -> pd.DataFrame:
    """Score months in new data (e.g. the organisers' hidden test set).

    Pass the training folder AND the test folder, so lag features have the history they need.
    """
    bundle = joblib.load(config.MODELS_DIR / BUNDLE)
    parts = [load_all(d, inspections_required=(i == 0)) for i, d in enumerate(raw_dirs)]
    tables = {k: pd.concat([p[k] for p in parts], ignore_index=True).drop_duplicates()
              for k in parts[0]}
    panel = build_panel(tables)
    panel["anomaly_score"] = anomaly_scores(bundle["anomaly"], panel)
    if months:
        panel = panel[panel["month"].isin(months)]
    out = panel[["area_id", "month"]].copy()
    out["p_hit"] = bundle["hit"].predict_proba(panel)
    out = out.join(bundle["amount"].predict(panel))
    return out.reset_index(drop=True)
