"""Build a ranked inspection plan for one month within a visit budget.

priority = P(hit) x expected amount x realisation rate / cost per inspection
Fairness rule: an area inspected in each of the last `max_consecutive` months is skipped,
so no single area is targeted month after month.
"""
from __future__ import annotations

import pandas as pd


def build_plan(scores: pd.DataFrame, month: str, budget: int, cost_per_inspection: float = 1500.0,
               realisation_rate: float = 0.6, max_consecutive: int = 2,
               history: pd.DataFrame | None = None) -> dict:
    df = scores[scores["month"] == month].copy()
    if df.empty:
        return {"month": month, "items": [], "summary": {}}

    df["expected_value"] = df["p_hit"] * df["amount_p50"] * realisation_rate
    df["priority"] = df["expected_value"] / max(cost_per_inspection, 1.0)

    skipped = set()
    if history is not None and max_consecutive > 0:
        months = sorted(m for m in history["month"].unique() if m < month)[-max_consecutive:]
        if len(months) == max_consecutive:
            recent = history[history["month"].isin(months) & (history["n_inspections"] > 0)]
            counts = recent.groupby("area_id")["month"].nunique()
            skipped = set(counts[counts >= max_consecutive].index)

    ranked = df[~df["area_id"].isin(skipped)].sort_values("priority", ascending=False)
    chosen = ranked.head(max(int(budget), 0))

    items = [{
        "rank": i + 1,
        "area_id": r.area_id,
        "p_hit": round(float(r.p_hit), 4),
        "amount_p10": round(float(r.amount_p10)), "amount_p50": round(float(r.amount_p50)),
        "amount_p90": round(float(r.amount_p90)),
        "expected_value": round(float(r.expected_value)),
        "priority": round(float(r.priority), 3),
        "reasons": r.reasons if "reasons" in df.columns else [],
    } for i, r in enumerate(chosen.itertuples())]

    random_ev = float(df["expected_value"].mean()) * len(items)
    plan_ev = float(chosen["expected_value"].sum())
    return {
        "month": month,
        "items": items,
        "summary": {
            "visits": len(items),
            "expected_hits": round(float(chosen["p_hit"].sum()), 1),
            "expected_recovery": round(plan_ev),
            "random_selection_recovery": round(random_ev),
            "uplift_vs_random": round(plan_ev / random_ev, 2) if random_ev else None,
            "inspection_cost": round(len(items) * cost_per_inspection),
            "areas_skipped_for_fairness": len(skipped),
        },
    }
