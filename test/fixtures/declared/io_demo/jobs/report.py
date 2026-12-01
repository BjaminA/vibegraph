"""Report on a symbol's bars."""
import pandas as pd

from store import paths as SP


def report(sym):
    df = pd.read_parquet(SP.DATA / "bars" / f"{sym}.parquet")
    return float(df["px"].mean())
