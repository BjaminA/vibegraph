"""The record store. Synthetic fixture for test:integrity-checks."""
import shutil
from pathlib import Path

KEPT = Path(__file__).resolve().parent.parent / "archive"


def archive(p: Path):
    """Keep a copy before the record changes."""
    KEPT.mkdir(exist_ok=True)
    shutil.copy(p, KEPT / p.name)


def load(text):
    import yaml  # optional: only this function needs it
    return yaml.safe_load(text)
