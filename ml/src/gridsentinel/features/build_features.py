"""Build the area x month feature table.

Rule against leakage: every feature for month t uses information up to month t-1 only,
because an inspection planned for month t can only see last month's audit and bills.
"""
from __future__ import annotations

import numpy as np
import pandas as pd

from gridsentinel.audit.energy_audit import area_audit

FEATURE_LABELS = {
    "atc_lag1": "Last month's AT&C loss in the area",
    "atc_roll3": "Average AT&C loss over the last 3 months",
    "atc_slope3": "AT&C loss trend over the last 3 months",
    "atc_vs_median": "AT&C loss compared with the median area",
    "be_lag1": "Billing efficiency last month",
    "ce_lag1": "Collection efficiency last month",
    "unbilled_kwh_per_consumer": "Unbilled energy per consumer",
    "zero_bill_share": "Share of consumers billed zero units",
    "flat_bill_share": "Share of flat or estimated bills",
    "avg_kwh_per_consumer": "Average units billed per consumer",
    "kwh_change": "Change in units billed per consumer",
    "cv_kwh": "Spread of consumption across consumers",
    "share_domestic": "Share of domestic consumers",
    "share_commercial": "Share of commercial consumers",
    "share_agri": "Share of irrigation consumers",
    "n_consumers": "Number of consumers",
    "past_inspections": "Inspections done here before",
    "past_hit_rate": "Past share of inspections that found theft",
    "months_since_inspection": "Months since the last inspection",
    "last_assessment": "Last assessment amount here",
    "anomaly_score": "Unusual consumption pattern score",
    "month_sin": "Season", "month_cos": "Season",
}

FEATURES = [k for k in FEATURE_LABELS if k != "anomaly_score"] + ["anomaly_score"]
PROFILE_FEATURES = ["zero_bill_share", "flat_bill_share", "avg_kwh_per_consumer", "kwh_change",
                    "cv_kwh", "unbilled_kwh_per_consumer"]


def build_panel(tables: dict[str, pd.DataFrame]) -> pd.DataFrame:
    fm, am, insp = tables["feeder_month"], tables["area_month"], tables["inspections"]
    audit = area_audit(fm)[["area_id", "month", "atc_pct", "be", "ce", "unbilled_kwh"]]

    # Full grid of areas x months so lags are correct even when a month is missing.
    areas = sorted(set(am["area_id"]) | set(audit["area_id"]))
    months = sorted(set(am["month"]) | set(audit["month"]) | set(insp["month"]))
    grid = pd.MultiIndex.from_product([areas, months], names=["area_id", "month"]).to_frame(index=False)

    df = (grid.merge(audit, on=["area_id", "month"], how="left")
              .merge(am, on=["area_id", "month"], how="left")
              .merge(insp, on=["area_id", "month"], how="left"))
    df[["n_inspections", "n_hits", "assessment_amount"]] = (
        df[["n_inspections", "n_hits", "assessment_amount"]].fillna(0))
    df = df.sort_values(["area_id", "month"]).reset_index(drop=True)
    g = df.groupby("area_id", sort=False)

    # --- audit history (lagged) ---
    df["atc_lag1"] = g["atc_pct"].shift(1)
    df["atc_roll3"] = g["atc_pct"].transform(lambda s: s.shift(1).rolling(3, min_periods=1).mean())
    df["atc_slope3"] = g["atc_pct"].shift(1) - g["atc_pct"].shift(3)
    med = df.groupby("month")["atc_lag1"].transform("median")
    df["atc_vs_median"] = df["atc_lag1"] - med
    df["be_lag1"] = g["be"].shift(1)
    df["ce_lag1"] = g["ce"].shift(1)

    # --- consumption profile (lagged) ---
    nc_lag = g["n_consumers"].shift(1)
    df["unbilled_kwh_per_consumer"] = g["unbilled_kwh"].shift(1) / nc_lag.replace(0, np.nan)
    for col in ["zero_bill_share", "flat_bill_share", "avg_kwh_per_consumer", "cv_kwh",
                "share_domestic", "share_commercial", "share_agri"]:
        df[f"_{col}_raw"] = df[col]
        df[col] = g[col].shift(1)
    df["kwh_change"] = df["avg_kwh_per_consumer"] / g["_avg_kwh_per_consumer_raw"].shift(2) - 1
    df["n_consumers"] = nc_lag

    # --- inspection history (strictly before this month) ---
    df["past_inspections"] = g["n_inspections"].transform(lambda s: s.cumsum().shift(1)).fillna(0)
    past_hits = g["n_hits"].transform(lambda s: s.cumsum().shift(1)).fillna(0)
    prior_rate = (df["n_hits"].sum() / max(df["n_inspections"].sum(), 1))
    df["past_hit_rate"] = (past_hits + 2 * prior_rate) / (df["past_inspections"] + 2)  # smoothed
    month_idx = df.groupby("area_id").cumcount()
    last_insp_idx = month_idx.where(df["n_inspections"] > 0)
    last_insp_idx = last_insp_idx.groupby(df["area_id"]).transform(lambda s: s.ffill().shift(1))
    df["months_since_inspection"] = (month_idx - last_insp_idx).fillna(99)
    last_amt = df["assessment_amount"].where(df["assessment_amount"] > 0)
    df["last_assessment"] = last_amt.groupby(df["area_id"]).transform(lambda s: s.ffill().shift(1)).fillna(0)

    # --- calendar ---
    m = pd.PeriodIndex(df["month"], freq="M").month
    df["month_sin"] = np.sin(2 * np.pi * m / 12)
    df["month_cos"] = np.cos(2 * np.pi * m / 12)

    # --- labels (this month) ---
    df["inspected"] = (df["n_inspections"] > 0).astype(int)
    df["hit"] = (df["n_hits"] > 0).astype(int)
    df["amount"] = df["assessment_amount"]

    df = df.drop(columns=[c for c in df.columns if c.startswith("_")])
    df["anomaly_score"] = np.nan          # filled by models.anomaly after fitting
    return df
