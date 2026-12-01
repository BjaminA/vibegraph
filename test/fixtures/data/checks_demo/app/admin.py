"""A shortcut that changes a status too."""
import json
from pathlib import Path


def force(root, slug, status):
    path = Path(root) / "data" / "jobs" / f"{slug}.json"
    rec = json.loads(path.read_text())
    rec["status"] = status
    path.write_text(json.dumps(rec, indent=2))
