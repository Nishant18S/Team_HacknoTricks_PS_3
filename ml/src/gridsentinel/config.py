"""Paths and settings. Everything can be overridden with environment variables."""
from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path

import yaml

ML_DIR = Path(__file__).resolve().parents[2]          # .../gridsentinel/ml
ROOT_DIR = ML_DIR.parent                               # .../gridsentinel

DATA_DIR = Path(os.getenv("GS_DATA_DIR", ROOT_DIR / "data"))
RAW_DIR = Path(os.getenv("GS_RAW_DIR", DATA_DIR / "raw"))
PROCESSED_DIR = Path(os.getenv("GS_PROCESSED_DIR", DATA_DIR / "processed"))
MODELS_DIR = Path(os.getenv("GS_MODELS_DIR", ML_DIR / "models"))
COLUMNS_FILE = Path(os.getenv("GS_COLUMNS_FILE", ML_DIR / "config" / "columns.yaml"))

# Number of most recent months held out for validation (time-based split).
VALID_MONTHS = int(os.getenv("GS_VALID_MONTHS", "3"))
RANDOM_STATE = 42


@lru_cache
def column_map() -> dict:
    with open(COLUMNS_FILE, encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def ensure_dirs() -> None:
    for d in (RAW_DIR, PROCESSED_DIR, MODELS_DIR):
        d.mkdir(parents=True, exist_ok=True)
