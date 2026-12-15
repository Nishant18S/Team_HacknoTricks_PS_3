"""Model A: probability that an inspection in an area-month finds theft.

LightGBM classifier, then isotonic calibration on the validation months (only when there
are at least 300 held-out inspected rows; with fewer, isotonic over-fits).
"""
from __future__ import annotations

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.isotonic import IsotonicRegression
from sklearn.linear_model import LogisticRegression
from sklearn.impute import SimpleImputer
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.metrics import average_precision_score, roc_auc_score, brier_score_loss

from gridsentinel.config import RANDOM_STATE

PARAMS = dict(n_estimators=400, learning_rate=0.03, num_leaves=15, min_child_samples=20,
              subsample=0.8, subsample_freq=1, colsample_bytree=0.8, reg_lambda=1.0,
              random_state=RANDOM_STATE, verbose=-1)


class HitModel:
    def __init__(self, features: list[str]):
        self.features = features
        self.clf = None
        self.calibrator = None

    def fit(self, train: pd.DataFrame, valid: pd.DataFrame | None = None):
        # No class re-weighting: plain log-loss keeps probabilities close to real hit rates,
        # which matters because they are multiplied by rupee amounts in the plan.
        self.clf = lgb.LGBMClassifier(**PARAMS)
        self.clf.fit(train[self.features], train["hit"])
        if valid is not None and valid["hit"].nunique() == 2 and len(valid) >= 300:
            raw = self.clf.predict_proba(valid[self.features])[:, 1]
            self.calibrator = IsotonicRegression(out_of_bounds="clip", y_min=0.01, y_max=0.99).fit(raw, valid["hit"])
        return self

    def predict_proba(self, df: pd.DataFrame) -> np.ndarray:
        raw = self.clf.predict_proba(df[self.features])[:, 1]
        return self.calibrator.predict(raw) if self.calibrator is not None else raw


def baseline_logreg(train: pd.DataFrame, features: list[str]):
    m = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                      LogisticRegression(max_iter=1000, class_weight="balanced"))
    return m.fit(train[features], train["hit"])


def precision_at_k(y_true, scores, frac=0.10) -> float:
    k = max(1, int(round(len(scores) * frac)))
    idx = np.argsort(-np.asarray(scores))[:k]
    return float(np.asarray(y_true)[idx].mean())


def classification_report(y_true, scores) -> dict:
    y_true = np.asarray(y_true)
    base = float(y_true.mean())
    p10 = precision_at_k(y_true, scores, 0.10)
    out = {"n": int(len(y_true)), "base_hit_rate": round(base, 4),
           "precision_at_top10pct": round(p10, 4),
           "lift_at_top10pct": round(p10 / base, 2) if base else None}
    if len(np.unique(y_true)) == 2:
        out["pr_auc"] = round(float(average_precision_score(y_true, scores)), 4)
        out["roc_auc"] = round(float(roc_auc_score(y_true, scores)), 4)
        out["brier"] = round(float(brier_score_loss(y_true, np.clip(scores, 0, 1))), 4)
    return out
