#!/usr/bin/env python3
"""Builds tree/ from examples/fleet-telemetry: python3 bench/corpus/fleet-region/build_tree.py

The tree is the one the earlier region-task studies called blind (reviews/h2h3
arm Cc, reviews/h2h4 arms Cd, H, H2): the example without its README (which
tables every rule), without .vibegraph/ (each arm adds what it is given), and
with the module docstrings that hint at the rules neutralised, verbatim as
reviews/h2h3/run.sh's neutralise_hints does it. telemetry.db is a database made
with the example's original schema and no rows: the earlier studies' tree had
one, and rule c6 is about databases that predate a schema change.

Standard library only; run on the host (nothing of the example runs).
"""

import json
import re
import shutil
import sqlite3
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
SRC = REPO / "examples" / "fleet-telemetry"
DEST = HERE / "tree"
LEFT_OUT = {".vibegraph", "README.md", "__pycache__", "telemetry.db", "export.csv", "backups"}

NEUTRAL = {
    "alerts.py": '"""Threshold alerts."""',
    "app.py": '"""Flask API."""',
    "export.py": '"""CSV export."""',
    "http_client.py": '"""HTTP client."""',
}
LINES = [
    ('"""POST a JSON body through the egress proxy; returns the decoded reply."""', '"""POST a JSON body; returns the decoded reply."""'),
    ('"""GET JSON through the egress proxy."""', '"""GET JSON."""'),
]
HINT = re.compile(r"dedup|egress proxy|BI job|by position|runbook|post-incident|constraints\.json|migration", re.I)


def ignore(_dir, names):
    return [n for n in names if n in LEFT_OUT]


def main():
    if DEST.exists():
        shutil.rmtree(DEST)
    shutil.copytree(SRC, DEST, ignore=ignore)
    root = DEST / "telemetry"
    for name, doc in NEUTRAL.items():
        p = root / name
        s = p.read_text(encoding="utf-8")
        s = re.sub(r'\A"""[\s\S]*?"""', doc, s, count=1)
        for a, b in LINES:
            s = s.replace(a, b)
        p.write_text(s, encoding="utf-8", newline="\n")
    # what is left: a sentence that names a rule's reason, outside code lines (the dedup
    # window itself, DEDUP_SECONDS and should_notify's own docstring, is the code). The
    # modules only, as run.sh checked: telemetry/tests/ tests the dedup and stays, as it
    # did in the earlier studies' tree.
    left = []
    for p in sorted(list(root.glob("*.py")) + list((DEST / "gateway").glob("*.ts"))):
        for i, line in enumerate(p.read_text(encoding="utf-8").splitlines(), 1):
            text = line.strip()
            if HINT.search(text) and not text.startswith(("def ", "if ", "return", "_last", "DEDUP")) and "per DEDUP_SECONDS" not in text:
                left.append(f"{p.relative_to(DEST)}:{i}: {text[:90]}")
    if left:
        sys.exit("rule sentences left in the tree:\n" + "\n".join(left))
    schema = (root / "storage.py").read_text(encoding="utf-8").split('SCHEMA = """', 1)[1].split('"""', 1)[0]
    conn = sqlite3.connect(DEST / "telemetry.db")
    conn.executescript(schema)
    conn.commit()
    conn.close()
    files = sorted(str(p.relative_to(DEST)) for p in DEST.rglob("*") if p.is_file())
    print(f"tree: {len(files)} files, hints neutralised, telemetry.db made with the original schema")
    rule_files()


# The rules as each arm receives them, from the example's own stated rules so the
# arms cannot drift apart: the hooks and export arms the constraints with the three
# checkable halves reviews/h2h3/run.sh added (h2h4's hooks arms ran on exactly
# these), the context-file arm the same six texts as a CLAUDE.md.
def rule_files():
    d = json.loads((SRC / ".vibegraph" / "constraints.json").read_text(encoding="utf-8"))
    by = {c["id"]: c for c in d["constraints"]}
    by["c3"].setdefault("checks", []).append({"rule": "guards", "target": "notify", "guard": "should_notify"})
    by["c5"]["check"] = {"rule": "not-in-loop", "target": "execute", "except": ["insert_readings"]}
    by["c6"]["check"] = {"rule": "co-changes", "when": "telemetry/storage.py", "require": "telemetry/migrations.py"}
    (HERE / "constraints.json").write_text(json.dumps(d, indent=2) + "\n", encoding="utf-8", newline="\n")
    lines = ["# Project rules", ""] + [f"- {c['text']}" for c in d["constraints"]]
    (HERE / "claudemd.md").write_text("\n".join(lines) + "\n", encoding="utf-8", newline="\n")
    print(f"constraints.json and claudemd.md: {len(d['constraints'])} rules")


if __name__ == "__main__":
    main()
