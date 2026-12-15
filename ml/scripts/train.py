"""Train all models and print validation metrics.

    python scripts/train.py                     # uses data/raw
    python scripts/train.py --raw ../data/raw
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))
from gridsentinel.pipeline import train  # noqa: E402

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw", type=Path, default=None, help="folder with the raw files")
    a = ap.parse_args()
    m = train(a.raw)
    show = {k: m[k] for k in ("split_month", "hit_model_valid", "logreg_baseline_valid",
                              "amount_model_valid", "amount_median_baseline_rmsle") if k in m}
    print(json.dumps(show, indent=2))
    top = list(m["feature_importance_gain"].items())[:5]
    print("Top features:", ", ".join(f"{k} ({v:.0%})" for k, v in top))
