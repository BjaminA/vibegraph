"""A generator: reads records, writes the output folder. Synthetic fixture for
test:receiver-effects (scripts/receiver_types.py)."""
import json
import os
import shutil
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DIST = ROOT / "dist"
DATA = ROOT / "data"
OUT = Path(__file__).resolve().parents[1] / "out"


def make_out():
    OUT.mkdir()


def write_json(path, obj):
    path.write_text(json.dumps(obj))


def build(records, out: Path):
    out.mkdir(parents=True, exist_ok=True)
    for name, rec in records.items():
        target = DIST / f"{name}.json"
        target.write_text(json.dumps(rec))
    index = DIST / "index.json"
    with index.open("w") as f:
        json.dump(list(records), f)
    for old in DIST.glob("*.tmp"):
        old.unlink()
    write_json(DIST / "all.json", records)
    write_json(DIST / "count.json", len(records))
    shutil.copy("a", "b")
    os.remove("x")


def load():
    return [json.loads(p.read_text()) for p in DATA.glob("*.json")]


def mixed(p):
    p.write_text("x")


def name_only(path):
    return path.write_text("not known: no caller says what it is")


def out_dir(root, sub):
    return root / sub if sub else root


def prepare(sub):
    d = out_dir(DIST, sub)
    d.mkdir(exist_ok=True)


def maybe_dir(root):
    if root.exists():
        return root
    return None


def use_maybe():
    m = maybe_dir(DIST)
    m.mkdir()


class Repo:
    def __init__(self, where):
        self.root = Path(where).resolve()
        self.name = "repo"

    def write(self, rel, text):
        (self.root / "_kept").mkdir(exist_ok=True)
        for old in sorted((self.root / "tmp").glob("*.tmp")):
            old.unlink()
        self.name.upper()
        return (self.root / rel).write_text(text)

    def outdir(self):
        return self.root / "runs"

    def report(self):
        (self.outdir()
         / "summary.md").write_text("done")


mixed(DIST / "a")
mixed("plain string")
