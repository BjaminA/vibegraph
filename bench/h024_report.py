#!/usr/bin/env python3
"""h024 step 1: count the classifications and the two readers' agreement.

  python3 bench/h024_report.py [--write]

Reads the classifying sessions' files from the bench cache (h024/<repo>/
class-A-*.jsonl, h024/second-pass.jsonl). --write stores the counts, with no
diff text, in bench/results/h024/step1.json.
"""

import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench.config import home  # noqa: E402

CLASSES = ("expressible", "structural-not-expressible", "not-structural")


def rows(path):
    return [json.loads(l) for l in path.read_text().splitlines() if l.strip()]


def main():
    base = home() / "h024"
    out = {"repos": {}, "second_pass": {}}
    first = {}
    for repo in ("mealie", "rallly"):
        index = json.loads((base / repo / "index.json").read_text())
        got = [r for f in sorted((base / repo).glob("class-A-*.jsonl")) for r in rows(f)]
        for r in got:
            first[(repo, int(r["i"]))] = r
        counts = {c: sum(1 for r in got if r["class"] == c) for c in CLASSES}
        other = [r for r in got if r["class"] not in CLASSES]
        out["repos"][repo] = {
            **{k: index[k] for k in ("pin", "c0", "year_commits", "first_half", "fix_commits", "sampled", "seed")},
            "classified": len(got), "counts": counts, "unknown_class": len(other),
            "expressible": [{"i": r["i"], "verb": r.get("verb"), "rule": r.get("rule")}
                            for r in got if r["class"] == "expressible"],
            "gaps": [{"i": r["i"], "kind": r.get("kind", "")} for r in got
                     if r["class"] == "structural-not-expressible"],
        }
    second = rows(base / "second-pass.jsonl")
    same, pairs = 0, []
    for r in second:
        a = first.get((r["repo"], int(r["i"])))
        if not a:
            continue
        agree = a["class"] == r["class"]
        same += agree
        if not agree:
            pairs.append({"repo": r["repo"], "i": r["i"], "first": a["class"], "second": r["class"],
                          "second_verb": r.get("verb"), "second_kind": r.get("kind")})
    out["second_pass"] = {"n": len(second), "agree": same, "disagree": pairs,
                          "counts": {c: sum(1 for r in second if r["class"] == c) for c in CLASSES}}
    print(json.dumps(out, indent=1))
    if "--write" in sys.argv:
        dest = Path(__file__).resolve().parent / "results" / "h024"
        dest.mkdir(parents=True, exist_ok=True)
        (dest / "step1.json").write_text(json.dumps(out, indent=1) + "\n", newline="\n")


if __name__ == "__main__":
    main()
