"""Load raw CSV/Parquet files, rename columns using config/columns.yaml and validate them."""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from gridsentinel.config import RAW_DIR, column_map

NUMERIC = {
    "feeder_month": ["input_kwh", "billed_kwh", "billed_amount", "collected_amount"],
    "area_month": ["n_consumers", "share_domestic", "share_commercial", "share_agri",
                   "zero_bill_share", "flat_bill_share", "avg_kwh_per_consumer", "cv_kwh"],
    "inspections": ["n_inspections", "n_hits", "assessment_amount"],
}


class DataError(ValueError):
    pass


def _read(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise DataError(f"File not found: {path}. Put the raw files in {path.parent} "
                        f"or change the file name in config/columns.yaml")
    if path.suffix.lower() == ".parquet":
        return pd.read_parquet(path)
    return pd.read_csv(path)


def load_table(name: str, raw_dir: Path | None = None) -> pd.DataFrame:
    """Load one logical table ('feeder_month', 'area_month' or 'inspections')."""
    cfg = column_map()
    raw_dir = Path(raw_dir or RAW_DIR)
    df = _read(raw_dir / cfg["files"][name])

    mapping = cfg[name]                       # internal -> raw
    missing = [raw for raw in mapping.values() if raw not in df.columns]
    if missing:
        raise DataError(f"{name}: columns {missing} not found. Columns present: "
                        f"{list(df.columns)}. Fix config/columns.yaml.")
    df = df.rename(columns={raw: internal for internal, raw in mapping.items()})
    df = df[list(mapping.keys())].copy()

    df["month"] = pd.to_datetime(df["month"].astype(str), format=cfg.get("month_format", "%Y-%m"),
                                 errors="coerce").dt.to_period("M").astype(str)
    if df["month"].isna().any() or (df["month"] == "NaT").any():
        raise DataError(f"{name}: some months could not be parsed; check month_format.")

    for col in NUMERIC[name]:
        df[col] = pd.to_numeric(df[col], errors="coerce")

    for key in [c for c in ("feeder_id", "area_id") if c in df.columns]:
        df[key] = df[key].astype(str)

    keys = [c for c in ("feeder_id", "area_id", "month") if c in df.columns]
    if name == "feeder_month":
        keys = ["feeder_id", "month"]
    dups = df.duplicated(keys).sum()
    if dups:
        df = df.groupby(keys, as_index=False).agg(
            {c: ("sum" if c in NUMERIC[name] else "first") for c in df.columns if c not in keys})
    return df


def load_all(raw_dir: Path | None = None, inspections_required: bool = True) -> dict[str, pd.DataFrame]:
    out = {n: load_table(n, raw_dir) for n in ("feeder_month", "area_month")}
    try:
        out["inspections"] = load_table("inspections", raw_dir)
    except DataError:
        if inspections_required:
            raise
        out["inspections"] = pd.DataFrame(columns=list(column_map()["inspections"].keys()))
    return out


def data_quality_report(tables: dict[str, pd.DataFrame]) -> dict:
    rep = {}
    for name, df in tables.items():
        rep[name] = {
            "rows": int(len(df)),
            "months": sorted(df["month"].unique().tolist()),
            "missing_values": {c: int(v) for c, v in df.isna().sum().items() if v},
        }
    return rep
