"""Make realistic-looking SAMPLE data so the whole project runs before you use the real data.

This data is invented. Never present results from it as real results.

    python scripts/make_synthetic_data.py                 # writes to ../data/raw
    python scripts/make_synthetic_data.py --out ../data/sample_test --months 3 --start 2026-04
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from gridsentinel.config import RAW_DIR  # noqa: E402


def make(out: Path, n_feeders=200, areas_per_feeder=3, months=12, start="2025-04", seed=7):
    rng = np.random.default_rng(seed)
    month_list = [str(p) for p in pd.period_range(start, periods=months, freq="M")]
    feeders, areas = [], []
    for f in range(n_feeders):
        aid = f"AREA{f + 1:03d}"
        fids = [f"FDR{f * areas_per_feeder + k + 1:03d}" for k in range(areas_per_feeder)]
        w = rng.dirichlet(np.ones(areas_per_feeder) * 4)
        if True:
            areas.append({
                "feeder_ids": fids, "weights": w, "area_id": aid,
                "theft": rng.beta(1.5, 6),                      # hidden theft propensity 0..1
                "n_consumers": int(rng.integers(400, 2500)),
                "dom": rng.uniform(0.55, 0.9), "com": rng.uniform(0.05, 0.25),
                "base_kwh": rng.uniform(70, 160),
                "tech_loss": rng.uniform(0.05, 0.09),
                "collect": rng.uniform(0.9, 1.0),
            })
    A = pd.DataFrame(areas)

    fm_rows, am_rows, in_rows = [], [], []
    for mi, m in enumerate(month_list):
        mon = pd.Period(m).month
        season = 1 + 0.25 * np.sin(2 * np.pi * (mon - 3) / 12)      # summer peak
        drift = 1 + 0.02 * mi * (A["theft"] > 0.35)                  # theft grows in bad areas
        theft_now = np.clip(A["theft"] * drift + rng.normal(0, 0.03, len(A)), 0, 0.8)
        n_c = (A["n_consumers"] * (1 + 0.002 * mi)).round().astype(int)
        true_kwh = A["base_kwh"] * season * n_c * rng.uniform(0.95, 1.05, len(A))
        billed_kwh = true_kwh * (1 - 0.6 * theft_now)
        input_kwh = true_kwh / (1 - A["tech_loss"])
        tariff = rng.uniform(5.5, 6.8, len(A))
        billed_amt = billed_kwh * tariff
        collected = billed_amt * np.clip(A["collect"] - 0.15 * theft_now + rng.normal(0, 0.02, len(A)), 0.6, 1.1)
        zero = np.clip(0.02 + 0.25 * theft_now + rng.normal(0, 0.01, len(A)), 0, 1)
        flat = np.clip(0.05 + 0.3 * theft_now + rng.normal(0, 0.02, len(A)), 0, 1)
        cv = np.clip(0.6 + 0.8 * theft_now + rng.normal(0, 0.05, len(A)), 0.2, 3)

        for i, r in A.iterrows():
            am_rows.append({"area_id": r.area_id, "month": m, "n_consumers": int(n_c[i]),
                            "share_domestic": round(r.dom, 3), "share_commercial": round(r.com, 3),
                            "share_agri": round(max(0, 1 - r.dom - r.com), 3),
                            "zero_bill_share": round(zero[i], 4), "flat_bill_share": round(flat[i], 4),
                            "avg_kwh_per_consumer": round(billed_kwh[i] / n_c[i], 2), "cv_kwh": round(cv[i], 3)})
            for fid, wt in zip(r.feeder_ids, r.weights):
                tilt = rng.normal(1, 0.04)          # feeders in one area differ a little
                fm_rows.append({"feeder_id": fid, "area_id": r.area_id, "month": m,
                                "input_kwh": round(input_kwh[i] * wt), "billed_kwh": round(billed_kwh[i] * wt * min(tilt, 1.05)),
                                "billed_amount": round(billed_amt[i] * wt * min(tilt, 1.05)),
                                "collected_amount": round(collected[i] * wt * min(tilt, 1.05))})
            # Inspections: chosen partly by rule of thumb, partly at random
            if rng.random() < 0.18 + 0.4 * theft_now[i]:
                n_insp = int(rng.integers(2, 8))
                p = np.clip(0.01 + 0.35 * theft_now[i] ** 1.5 + 0.2 * zero[i], 0, 0.9)
                hits = int(rng.binomial(n_insp, p))
                amt = float(sum(rng.lognormal(np.log(18000 + 60000 * theft_now[i]), 0.6) for _ in range(hits)))
                in_rows.append({"area_id": r.area_id, "month": m, "n_inspections": n_insp,
                                "n_hits": hits, "assessment_amount": round(amt)})

    out.mkdir(parents=True, exist_ok=True)
    pd.DataFrame(fm_rows).to_csv(out / "feeder_month.csv", index=False)
    pd.DataFrame(am_rows).to_csv(out / "area_month.csv", index=False)
    pd.DataFrame(in_rows).to_csv(out / "inspections.csv", index=False)
    print(f"Wrote SAMPLE data to {out}: {len(fm_rows)} feeder rows, {len(in_rows)} inspection rows")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", type=Path, default=RAW_DIR)
    ap.add_argument("--months", type=int, default=12)
    ap.add_argument("--start", default="2025-04")
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    make(a.out, months=a.months, start=a.start, seed=a.seed)
