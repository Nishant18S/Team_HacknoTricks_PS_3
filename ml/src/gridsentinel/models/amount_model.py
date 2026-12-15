"""Model B: assessment amount when theft is found, as a range (P10 / P50 / P90).

Amounts are very skewed, so the models learn log1p(amount) with LightGBM's quantile objective.
"""
from __future__ import annotations

import lightgbm as lgb
import numpy as np
import pandas as pd

from gridsentinel.config import RANDOM_STATE

QUANTILES = (0.1, 0.5, 0.9)


class AmountModel:
    def __init__(self, features: list[str]):
        self.features = features
        self.models: dict[float, lgb.LGBMRegressor] = {}
        self.fallback = 0.0

    def fit(self, train: pd.DataFrame):
        rows = train[(train["hit"] == 1) & (train["amount"] > 0)]
        self.fallback = float(rows["amount"].median()) if len(rows) else 0.0
        if len(rows) < 30:
            return self
        y = np.log1p(rows["amount"])
        for q in QUANTILES:
            m = lgb.LGBMRegressor(objective="quantile", alpha=q, n_estimators=300, learning_rate=0.03,
                                  num_leaves=15, min_child_samples=15, random_state=RANDOM_STATE, verbose=-1)
            self.models[q] = m.fit(rows[self.features], y)
        return self

    def predict(self, df: pd.DataFrame) -> pd.DataFrame:
        if not self.models:
            v = np.full(len(df), self.fallback)
            return pd.DataFrame({"amount_p10": v, "amount_p50": v, "amount_p90": v}, index=df.index)
        preds = {q: np.expm1(m.predict(df[self.features])) for q, m in self.models.items()}
        p10, p50, p90 = (np.clip(preds[q], 0, None) for q in QUANTILES)
        # quantile models can cross; sort so p10 <= p50 <= p90
        stacked = np.sort(np.vstack([p10, p50, p90]), axis=0)
        return pd.DataFrame({"amount_p10": stacked[0], "amount_p50": stacked[1], "amount_p90": stacked[2]},
                            index=df.index)


def regression_report(y_true, pred_df: pd.DataFrame) -> dict:
    y = np.asarray(y_true, dtype=float)
    p50 = pred_df["amount_p50"].to_numpy()
    rmsle = float(np.sqrt(np.mean((np.log1p(p50) - np.log1p(y)) ** 2)))
    mae = float(np.mean(np.abs(p50 - y)))
    cover = float(np.mean((y >= pred_df["amount_p10"]) & (y <= pred_df["amount_p90"])))
    return {"n": int(len(y)), "rmsle": round(rmsle, 4), "mae": round(mae, 0),
            "p10_p90_coverage": round(cover, 3)}
