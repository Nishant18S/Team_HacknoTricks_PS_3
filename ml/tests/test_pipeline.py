import sys
from pathlib import Path

import pandas as pd
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from gridsentinel.audit.energy_audit import add_efficiencies  # noqa: E402


def test_atc_formula():
    df = pd.DataFrame({"input_kwh": [100.0], "billed_kwh": [80.0],
                       "billed_amount": [500.0], "collected_amount": [450.0]})
    out = add_efficiencies(df).iloc[0]
    assert out.be == pytest.approx(0.8)
    assert out.ce == pytest.approx(0.9)
    assert out.atc_pct == pytest.approx(28.0)


def test_zero_input_is_nan():
    df = pd.DataFrame({"input_kwh": [0.0], "billed_kwh": [0.0],
                       "billed_amount": [0.0], "collected_amount": [0.0]})
    assert pd.isna(add_efficiencies(df).iloc[0].atc_pct)


def test_end_to_end(tmp_path, monkeypatch):
    monkeypatch.setenv("GS_PROCESSED_DIR", str(tmp_path / "processed"))
    monkeypatch.setenv("GS_MODELS_DIR", str(tmp_path / "models"))
    import importlib
    import gridsentinel.config as cfg
    importlib.reload(cfg)
    import gridsentinel.pipeline as pl
    importlib.reload(pl)
    sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
    from make_synthetic_data import make
    raw = tmp_path / "raw"
    make(raw, n_feeders=20, months=8)
    m = pl.train(raw, log=lambda *_: None)
    assert "hit_model_valid" in m
    assert (tmp_path / "processed" / "scores.parquet").exists()
