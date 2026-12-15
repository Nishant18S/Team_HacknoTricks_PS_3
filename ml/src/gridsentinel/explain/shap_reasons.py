"""Turn SHAP values into the top reasons, in plain words, for each flagged area."""
from __future__ import annotations

import numpy as np
import pandas as pd
import warnings

import shap

warnings.filterwarnings("ignore", message=".*TreeExplainer shap values output has changed.*")

from gridsentinel.features.build_features import FEATURE_LABELS


class Explainer:
    def __init__(self, lgbm_classifier, features: list[str]):
        self.features = features
        self.explainer = shap.TreeExplainer(lgbm_classifier)

    def shap_values(self, df: pd.DataFrame) -> np.ndarray:
        vals = self.explainer.shap_values(df[self.features])
        if isinstance(vals, list):          # older shap returns [neg, pos]
            vals = vals[1]
        vals = np.asarray(vals)
        if vals.ndim == 3:                  # (n, features, classes)
            vals = vals[:, :, 1]
        return vals

    def top_reasons(self, df: pd.DataFrame, k: int = 3) -> list[list[dict]]:
        vals = self.shap_values(df)
        out = []
        X = df[self.features].to_numpy()
        for i in range(len(df)):
            order = np.argsort(-vals[i])
            reasons = []
            for j in order:
                if vals[i, j] <= 0 or len(reasons) == k:
                    break
                f = self.features[j]
                reasons.append({"feature": f, "label": FEATURE_LABELS.get(f, f),
                                "value": None if np.isnan(X[i, j]) else round(float(X[i, j]), 4),
                                "impact": round(float(vals[i, j]), 4)})
            out.append(reasons)
        return out
