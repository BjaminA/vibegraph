"""Pull bars for a symbol into the store."""
import json

import pandas as pd

from store.paths import DATA


def pull(sym):
    df = pd.DataFrame({"t": [1, 2], "px": [10.0, 10.5]})
    df.to_parquet(DATA / "bars" / f"{sym}.parquet", index=False)
    (DATA / "manifest.json").write_text(json.dumps({"symbol": sym}))
    return len(df)
