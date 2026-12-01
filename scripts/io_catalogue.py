"""THE I/O CATALOGUE (2026-11-03, M-DECLARED.3).

A field review on a Python research platform: of 1,543 calls that read or
write its data, `to_parquet` (201) and `read_parquet` (312) carried no effect
at all, so its data store had no zones and the run floor let them run without
asking. The catalogue (scripts/io_effects.json, data, not code) says which
library calls read or write a file and which argument names it; receiver
typing (receiver_types.py) applies it with its own path evaluator, so the path
is read the way a Path's is.

A call's head is read through the file's import aliases (`import pandas as
pd`: `pd.read_parquet` is `pandas.read_parquet`; `from pandas import
read_parquet`); `*.method` matches any receiver. A call that does not pass the
path argument reads or writes no file (`df.to_csv()` returns text) and is
left alone.
"""

import json
import os
import re
from typing import Dict, List, Optional

_HERE = os.path.dirname(os.path.abspath(__file__))
_WRITE_MODE = re.compile(r"""^\s*(?:mode\s*=\s*)?[rbuRBU]?["'][^"']*[wax+][^"']*["']\s*$""")


def load_catalogue() -> List[dict]:
    try:
        with open(os.path.join(_HERE, "io_effects.json"), encoding="utf-8") as f:
            return [e for e in json.load(f).get("effects", []) if isinstance(e, dict) and e.get("call")]
    except (OSError, ValueError):
        return []


_CATALOGUE = load_catalogue()
_BY_CALL = {e["call"]: e for e in _CATALOGUE if not e["call"].startswith("*.")}
_BY_METHOD = {e["call"][2:]: e for e in _CATALOGUE if e["call"].startswith("*.")}


def import_aliases(nodes: List[dict]) -> Dict[str, str]:
    """What each name a file binds by import means: `pd` → `pandas`,
    `pq` → `pyarrow.parquet`, `read_parquet` → `pandas.read_parquet`."""
    out: Dict[str, str] = {}
    for n in nodes:
        if n.get("type") == "import":
            for raw in n.get("names") or []:
                name, _, alias = str(raw).partition(" as ")
                name, alias = name.strip(), alias.strip()
                out[alias or name.split(".")[0]] = name if alias else name.split(".")[0]
        elif n.get("type") == "import_from" and n.get("module") and not str(n.get("module")).startswith("."):
            for raw in n.get("names") or []:
                name, _, alias = str(raw).partition(" as ")
                out[(alias or name).strip()] = f"{n['module']}.{name.strip()}"
    return out


def match(callee: str, aliases: Dict[str, str]) -> Optional[dict]:
    """The catalogue row a call is, or None."""
    if not callee or callee.startswith("?"):
        return None
    head, _, rest = callee.partition(".")
    full = f"{aliases[head]}.{rest}" if rest and head in aliases else aliases.get(callee, callee)
    if full in _BY_CALL:
        return _BY_CALL[full]
    if "." in callee:
        return _BY_METHOD.get(callee.rsplit(".", 1)[-1])
    return None


def op_of(row: dict, args: List[str]) -> Optional[str]:
    """read / write for this call, or None when it names no file."""
    p = row.get("path")
    if isinstance(p, int) and len(args) <= p:
        return None
    if row["op"] == "open":
        m = row.get("mode")
        mode = args[m] if isinstance(m, int) and len(args) > m else next((a for a in args if a.strip().startswith("mode")), "")
        return "write" if mode and _WRITE_MODE.match(mode) else "read"
    return row["op"]
