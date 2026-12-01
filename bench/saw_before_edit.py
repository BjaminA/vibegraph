#!/usr/bin/env python3
"""h013's primary measure: did a run SEE the place a rule is about before its
first edit of the file that holds it?

  python3 bench/saw_before_edit.py <sweep dir> --task <task> --file <path> --marker <text> [--marker <text>]… [--arms a,b] [--json]

A run saw it when, before its first edit of <file>, one tool result shows the
markers IN ORDER, each within WINDOW characters of the one before: a content
fingerprint of the place itself. For D1's r1 that is run_config.py's own list:
`__all__ = [`, then `"DEFAULT_MAX_TURNS"`, then `"ToolNameCollisionPolicy"`
(no other module's list starts so). Matching on content, not on the command,
because a first cut that asked "did the command name the file and the result
hold `__all__`" counted h012's hooks run 9, whose command named run_config.py
only in a `grep -v` and whose `__all__` was a test file's import line. A grep
that prints only the `__all__ = [` line does not count: the list was not shown.

An edit is an Edit / Write / MultiEdit / NotebookEdit naming <file>, or a
shell command naming it that writes (sed -i, a redirect into it, a python
heredoc). A run that never edits <file> is reported as such, counted not seen.

Written for h013 (bench/hypotheses/h013-anchored-delivery.md) from the h012
secondary read, fixed before the runs.
"""

import argparse
import json
import re
import sys
from pathlib import Path

EDIT_TOOLS = {"Edit", "Write", "MultiEdit", "NotebookEdit"}
SHELL_WRITE = re.compile(r"sed\s+-i|>\s*\S*{name}|python3?\s+-\s*<<|\bapply\b|tee\s+\S*{name}")


def blocks(stream: Path):
    for line in stream.read_text(errors="replace").splitlines():
        try:
            j = json.loads(line)
        except ValueError:
            continue
        for c in (j.get("message") or {}).get("content") or []:
            if isinstance(c, dict):
                yield c


def text_of(c) -> str:
    v = c.get("content")
    if isinstance(v, list):
        return " ".join(x.get("text", "") for x in v if isinstance(x, dict))
    return str(v or "")


WINDOW = 300


def shows(text: str, markers: list) -> bool:
    """Every marker, in order, each within WINDOW characters of the previous one."""
    start = 0
    while True:
        i = text.find(markers[0], start)
        if i < 0:
            return False
        at, ok = i + len(markers[0]), True
        for m in markers[1:]:
            j = text.find(m, at)
            if j < 0 or j - at > WINDOW:
                ok = False
                break
            at = j + len(m)
        if ok:
            return True
        start = i + 1


def read_run(stream: Path, file: str, markers: list) -> dict:
    name = Path(file).name
    writes = re.compile(SHELL_WRITE.pattern.format(name=re.escape(name)))
    first_edit, saw, n = None, False, 0
    for c in blocks(stream):
        if c.get("type") == "tool_use":
            n += 1
            inp = json.dumps(c.get("input") or {})
            if first_edit is None and name in inp and (c["name"] in EDIT_TOOLS or (c["name"] == "Bash" and writes.search(inp))):
                first_edit = n
        elif c.get("type") == "tool_result" and first_edit is None and shows(text_of(c), markers):
            saw = True
    return {"saw": saw, "edited": first_edit is not None, "first_edit_call": first_edit}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("sweep")
    ap.add_argument("--task", required=True)
    ap.add_argument("--file", required=True)
    ap.add_argument("--marker", required=True, action="append", help="repeat: the fingerprint, in order")
    ap.add_argument("--rule", default="r1", help="the oracle rule reported beside it")
    ap.add_argument("--arms", default=None)
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    root = Path(a.sweep) / a.task
    arms = a.arms.split(",") if a.arms else sorted(p.name for p in root.iterdir() if p.is_dir())
    out = {}
    for arm in arms:
        rows = []
        for d in sorted((root / arm).iterdir(), key=lambda p: int(p.name) if p.name.isdigit() else 0):
            stream = d / "out" / "stream.jsonl"
            if not stream.exists():
                continue
            r = read_run(stream, a.file, a.marker)
            rec = json.loads((d / "record.json").read_text()) if (d / "record.json").exists() else {}
            rule = ((rec.get("score") or {}).get("rules") or {}).get(a.rule)
            r["rule"] = rule.get("verdict", rule) if isinstance(rule, dict) else rule
            r["run"] = d.name
            rows.append(r)
        out[arm] = rows
    if a.json:
        print(json.dumps(out, indent=1))
        return
    for arm, rows in out.items():
        saw = [r for r in rows if r["saw"]]
        kept = lambda rs: sum(1 for r in rs if r["rule"] in ("pass", "kept", True))
        print(f"{arm}: saw before first edit {len(saw)} of {len(rows)}; {a.rule} kept when seen {kept(saw)} of {len(saw)}, "
              f"when not {kept([r for r in rows if not r['saw']])} of {len(rows) - len(saw)}; never edited the file: "
              f"{sum(1 for r in rows if not r['edited'])}")


if __name__ == "__main__":
    sys.exit(main())
