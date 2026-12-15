"""Score new months, e.g. the organisers' hidden test data, and write a CSV.

    python scripts/score_hidden.py --history ../data/raw --test ../data/test --out predictions.csv

The output columns are area_id, month, p_hit, amount_p10, amount_p50, amount_p90.
Check the Stage 2 Submission Guide for the exact format the organisers want and rename
or reshape the columns at the bottom of this file if needed.
"""
import argparse
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from gridsentinel.config import RAW_DIR  # noqa: E402
from gridsentinel.ingest.load import load_table  # noqa: E402
from gridsentinel.pipeline import score_new  # noqa: E402

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--history", type=Path, default=RAW_DIR, help="training data folder (for lag features)")
    ap.add_argument("--test", type=Path, required=True, help="folder with the test files (same format)")
    ap.add_argument("--out", type=Path, default=Path("predictions.csv"))
    a = ap.parse_args()

    test_months = sorted(load_table("area_month", a.test)["month"].unique())
    preds = score_new([a.history, a.test], months=test_months)
    preds.to_csv(a.out, index=False)
    print(f"Scored {len(preds)} area-months for {test_months} -> {a.out}")
