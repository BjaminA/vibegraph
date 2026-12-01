"""Reads and writes the records."""
import json
from pathlib import Path

from pydantic import BaseModel

from app.check import Validator, validate

KINDS = ("jobs", "orgs")


class Org(BaseModel):
    slug: str
    name: str
    town: str


def load_all(root):
    out = {}
    for kind in KINDS:
        for path in sorted((root / "data" / kind).glob("*.json")):
            rec = json.loads(path.read_text())
            out[rec["slug"]] = rec
    return out


def close_job(root, slug):
    path = root / "data" / "jobs" / f"{slug}.json"
    rec = json.loads(path.read_text())
    validate(rec, root / "schemas" / "job.schema.json")
    employer = rec["employer"]["ref"]
    rec["status"] = "closed"
    path.write_text(json.dumps(rec, indent=2))
    return employer


def build_reports(root):
    records = load_all(root)
    report = {"count": len(records)}
    report["open"] = sum(1 for r in records.values() if r.get("status") == "open")
    (root / "reports" / "summary.json").write_text(json.dumps(report))


class Tags:
    def __init__(self, root):
        self.doc = json.loads((root / "data" / "_tags.json").read_text())

    def check(self, root):
        return Validator().validate(self.doc, root / "schemas" / "tags.json")

    def names(self):
        return [t["name"] for t in self.doc["tags"]]


def save_any(root, kind, slug, doc):
    (root / "data" / kind / f"{slug}.json").write_text(json.dumps(doc))


def check_all(root):
    for kind in KINDS:
        for path in sorted((root / "data" / kind).glob("*.json")):
            validate(json.loads(path.read_text()), root / "schemas" / "job.schema.json")
