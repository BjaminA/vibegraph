#!/usr/bin/env python3
"""h018 test A: which human-sourced rules name a test or a check the project
runs in their "Enforced by" column. Zero tokens. The rule below was written
before the column was read (bench/hypotheses/h018-bind-to-own-checks.md).

  python3 bench/bindable.py [--json]

Classes, first match wins:
- none:      the column is empty or says nothing enforces it;
- test:      it names a test (a test file, a test function, a tests/ directory);
- check:     it names a check the project runs (CI, a workflow, pre-commit, a
             make/just/npm/uv/tox target, a script);
- runtime:   it names enforcement inside the code itself (a runtime check, a
             raise, validation, the type system) or review;
- unclassified: anything else, listed for a hand reading.
test and check are bindable.
"""

import argparse
import json
import re
from pathlib import Path

BENCH = Path(__file__).resolve().parent
REPOS = ["openai__openai-agents-python", "pydantic__pydantic-ai", "PrefectHQ__fastmcp", "honojs__hono"]
IN_199 = {"openai__openai-agents-python", "PrefectHQ__fastmcp", "honojs__hono"}

NONE = re.compile(r"^\s*(|[-–—]|none\.?|nothing\.?|n/?a\.?|not enforced\.?|nothing (automated|enforces it)\.?)\s*$", re.I)
TEST = re.compile(r"\btests?/|\btest_\w+|\.test\.[jt]sx?|\.spec\.[jt]sx?|_test\.py|\btest(s)? (file|suite|case)|\bpytest\b|\bvitest\b|`test\w*`", re.I)
CHECK = re.compile(r"\.github/(workflows|scripts)|\bworkflow\b|\bci\b|pre-commit|\b(make|just|npm run|pnpm|bun run|uv run|tox|nox)\b|\bscripts?/|\blint\b|\bruff\b|\bmypy\b|\bpyright\b|\beslint\b|\btsc\b|\bloq\b", re.I)
RUNTIME = re.compile(r"runtime|\braises?\b|validat|type system|\btyped?\b|review|assert|guard|in the code|by the code", re.I)


def by_label(text: str) -> str:
    """2026-11-20 (deviation, recorded in h018): the column begins with its
    builders' own label (`test (…)`, `partial: …`, `none`, `unknown`, `CI …`,
    `lint …`, `config …`). The pattern rule below ignored it and counted
    "none (tests/x.py tests the runner, not the convention)" as a test. This
    reads the label: test and CI are bindable; a partial one (`test (partial`,
    `partial`, `lint, partial`) is counted apart."""
    t = text.strip().lower()
    head = re.match(r"([a-z]+)", t)
    label = head.group(1) if head else ""
    partial = "partial" in t[:40]
    if label in ("test", "ci"):
        return "bindable-partial" if partial else "bindable"
    if label in ("partial", "lint"):
        return "bindable-partial"
    return "not" if label in ("none", "unknown", "config", "") else "unlabelled"


def classify(text: str) -> str:
    t = re.sub(r"\s+", " ", text.replace("`", "`")).strip()
    if NONE.match(t):
        return "none"
    if TEST.search(t):
        return "test"
    if CHECK.search(t):
        return "check"
    if RUNTIME.search(t):
        return "runtime"
    return "unclassified"


def rows(repo: str) -> list:
    out = []
    for line in (BENCH / "outside" / "invariants" / f"{repo}.md").read_text().splitlines():
        if not re.match(r"^\| I\d\d ", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        enforced = cells[5] if len(cells) > 5 else ""
        out.append({"repo": repo, "id": cells[0], "rule": cells[1], "enforced_by": enforced, "class": classify(enforced),
                    "label_class": by_label(enforced)})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    allrows = [r for repo in REPOS for r in rows(repo)]
    out = BENCH / "results" / "h018" / "bindable.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(allrows, indent=1))
    for label, sel in (("all 262", allrows), ("the 199 (h016, h017)", [r for r in allrows if r["repo"] in IN_199])):
        n = len(sel)
        c = {k: sum(r["class"] == k for r in sel) for k in ("test", "check", "runtime", "none", "unclassified")}
        b = c["test"] + c["check"]
        print(f"{label}: {n} rules; bindable {b} ({100 * b / n:.1f}%): {c}")
    print("BY THE COLUMN'S OWN LABEL (the result; the pattern rule above is the pre-registered method, kept for the record):")
    for label, sel in (("all 262", allrows), ("the 199", [r for r in allrows if r["repo"] in IN_199])):
        c = {k: sum(r["label_class"] == k for r in sel) for k in ("bindable", "bindable-partial", "not", "unlabelled")}
        print(f"  {label}: bindable {c['bindable']} ({100 * c['bindable'] / len(sel):.1f}%), partial {c['bindable-partial']}, "
              f"not {c['not']}, unlabelled {c['unlabelled']}")
    for repo in REPOS:
        sel = [r for r in allrows if r["repo"] == repo]
        print(f"  {repo}: {sum(r['label_class'] == 'bindable' for r in sel)} bindable, "
              f"{sum(r['label_class'] == 'bindable-partial' for r in sel)} partial, of {len(sel)}")
    print("unclassified, for a hand reading:")
    for r in allrows:
        if r["class"] == "unclassified":
            print(f"  {r['repo']} {r['id']}: {r['enforced_by'][:160]}")
    print(f"-> {out}")


if __name__ == "__main__":
    main()
