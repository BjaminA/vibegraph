"""A write no catalogue entry covers, and a call that returns text."""
import pandas as pd

from store.paths import DATA


def archive(df: pd.DataFrame):
    df.to_orc(DATA / "archive" / "all.orc")
    return df.to_csv()
