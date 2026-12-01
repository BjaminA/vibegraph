"""The one place a job's status should change."""
import json
from pathlib import Path


def close_job(root, slug):
    path = Path(root) / "data" / "jobs" / f"{slug}.json"
    rec = json.loads(path.read_text())
    rec["status"] = "closed"
    path.write_text(json.dumps(rec, indent=2))
