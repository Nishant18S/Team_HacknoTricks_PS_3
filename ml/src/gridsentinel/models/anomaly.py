"""Unsupervised anomaly score on the consumption profile (Isolation Forest).

Higher score = more unusual. Fitted on training months only, then used as a feature.
"""
from __future__ import annotations

import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest
from sklearn.impute import SimpleImputer
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from gridsentinel.config import RANDOM_STATE
from gridsentinel.features.build_features import PROFILE_FEATURES


def fit_anomaly(train: pd.DataFrame):
    model = make_pipeline(SimpleImputer(strategy="median"), StandardScaler(),
                          IsolationForest(n_estimators=300, contamination="auto",
                                          random_state=RANDOM_STATE))
    model.fit(train[PROFILE_FEATURES])
    return model


def anomaly_scores(model, df: pd.DataFrame) -> np.ndarray:
    # score_samples: higher = more normal, so negate
    return -model.score_samples(df[PROFILE_FEATURES])
