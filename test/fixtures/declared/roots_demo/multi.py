"""Several modules on one line, two of them aliased."""
import pandas as pd, json as js, os


def dump(rows):
    return js.dumps(pd.DataFrame(rows).to_dict()), os.sep
