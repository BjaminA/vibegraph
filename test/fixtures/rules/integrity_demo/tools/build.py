"""Builds dist/out.json from data/. The only writer of dist/."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def build():
    records = [json.loads(p.read_text()) for p in sorted((ROOT / "data").glob("*.json"))]
    out = ROOT / "dist" / "out.json"
    out.write_text(json.dumps(records))


if __name__ == "__main__":
    build()
