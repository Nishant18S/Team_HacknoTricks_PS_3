"""Energy audit: billing efficiency, collection efficiency and AT&C loss.

    BE  = billed kWh / input kWh
    CE  = amount collected / amount billed
    AT&C loss % = (1 - BE x CE) x 100
"""
from __future__ import annotations

import numpy as np
import pandas as pd


def _safe_div(a, b):
    a = np.asarray(a, dtype=float)
    b = np.asarray(b, dtype=float)
    out = np.full_like(a, np.nan, dtype=float)
    np.divide(a, b, out=out, where=b > 0)
    return out


def add_efficiencies(df: pd.DataFrame) -> pd.DataFrame:
    df = df.copy()
    df["be"] = _safe_div(df["billed_kwh"], df["input_kwh"])
    # Collection efficiency above 100% happens when past arrears are collected; keep it, cap at 1.2
    df["ce"] = np.clip(_safe_div(df["collected_amount"], df["billed_amount"]), 0, 1.2)
    df["atc_pct"] = (1 - df["be"] * df["ce"]) * 100
    df["unbilled_kwh"] = (df["input_kwh"] - df["billed_kwh"]).clip(lower=0)
    return df


def feeder_audit(feeder_month: pd.DataFrame) -> pd.DataFrame:
    """Per feeder per month AT&C, plus a rank within each month (1 = worst)."""
    out = add_efficiencies(feeder_month)
    out["rank_in_month"] = out.groupby("month")["atc_pct"].rank(ascending=False, method="min")
    out = out.sort_values(["feeder_id", "month"])
    out["atc_change_3m"] = out.groupby("feeder_id")["atc_pct"].diff(3)
    return out.reset_index(drop=True)


def area_audit(feeder_month: pd.DataFrame) -> pd.DataFrame:
    """Sum feeders up to area level, then recompute efficiencies (never average percentages)."""
    agg = (feeder_month.groupby(["area_id", "month"], as_index=False)
           [["input_kwh", "billed_kwh", "billed_amount", "collected_amount"]].sum())
    return add_efficiencies(agg)


def system_summary(feeder_month: pd.DataFrame, month: str | None = None) -> dict:
    df = feeder_month if month is None else feeder_month[feeder_month["month"] == month]
    tot = df[["input_kwh", "billed_kwh", "billed_amount", "collected_amount"]].sum()
    be = tot.billed_kwh / tot.input_kwh if tot.input_kwh else float("nan")
    ce = tot.collected_amount / tot.billed_amount if tot.billed_amount else float("nan")
    return {
        "month": month,
        "input_mu": round(tot.input_kwh / 1e6, 3),
        "billed_mu": round(tot.billed_kwh / 1e6, 3),
        "billing_efficiency": round(be * 100, 2),
        "collection_efficiency": round(ce * 100, 2),
        "atc_loss_pct": round((1 - be * ce) * 100, 2),
    }
