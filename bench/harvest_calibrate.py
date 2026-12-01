#!/usr/bin/env python3
"""Calibrate the rule harvest's score for its two new sources (comment, commit)
on repositories other than the one it is measured on. Zero tokens.

  python3 bench/harvest_calibrate.py --vg <checkout> [--repos a,b,c] [--json]
  python3 bench/harvest_calibrate.py --vg <checkout> --apply COMMENT,COMMIT --repos honojs__hono   (once, after the choice)

Pre-registered in bench/hypotheses/h014-autonomous-discovery.md (2026-11-12):
- trees: each repository's pinned commit with its history, agent files removed
  from the tree and from every commit, as h014 builds a tree;
- the knob: one bonus per new source, integers 0 to 5, added to the score the
  harvest gives (prose, header and docstring scores unchanged); threshold 5;
- recall: of the reference invariants in reach (a candidate at their place at
  threshold 0), the share that clears; reference-matched precision: of what
  clears, the share at a reference invariant's place (a lower bound);
- the choice: highest F1, pooled over the calibration repositories; ties to
  the setting that clears fewer candidates. hono is held out and refused here
  unless --apply names a setting already chosen.
"""

import argparse
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from discover import PATHSPECS  # noqa: E402
from harvest_reach import harvest, reached, targets  # noqa: E402
from vgbench.config import home  # noqa: E402

BENCH = Path(__file__).resolve().parent
CALIBRATION = ["openai__openai-agents-python", "pydantic__pydantic-ai", "PrefectHQ__fastmcp"]
HELD_OUT = "honojs__hono"
THRESHOLD = 5
GRID = range(0, 6)


def reference(repo: str) -> list:
    rows = []
    for line in (BENCH / "outside" / "invariants" / f"{repo}.md").read_text().splitlines():
        if not re.match(r"^\| I\d+ ", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        rows.append({"id": cells[0], "rule": cells[1], "discovered_in": cells[2], "written_in": cells[3], "source_class": cells[4]})
    return rows


def pinned(repo: str) -> str:
    text = (BENCH / "outside" / "invariants" / f"{repo}.md").read_text()
    return re.search(r"\*\*Commit:\*\* `([0-9a-f]{40})`", text).group(1)


def git(*a, cwd=None):
    return subprocess.run(["git", *a], cwd=cwd, check=True, capture_output=True).stdout


def tree(repo: str) -> Path:
    """The pinned commit with its history, agent files out of both (cached)."""
    work = home() / "calibration" / repo / "work"
    if (work / ".git").exists():
        return work
    src = home() / "outside" / repo
    sha = pinned(repo)
    shutil.rmtree(work, ignore_errors=True)
    work.mkdir(parents=True)
    git("init", "-q", "-b", "main", cwd=work)
    git("fetch", "-q", str(src), sha, cwd=work)
    git("checkout", "-q", "-B", "main", "FETCH_HEAD", cwd=work)
    rm = "git rm -r -q --cached --ignore-unmatch -- " + " ".join(f"'{p}'" for p in PATHSPECS)
    subprocess.run(["git", "filter-branch", "-f", "--index-filter", rm, "--prune-empty", "--", "main"], cwd=work, check=True,
                   capture_output=True, env={"FILTER_BRANCH_SQUELCH_WARNING": "1", "PATH": "/usr/bin:/bin"})
    shutil.rmtree(work / ".git" / "refs" / "original", ignore_errors=True)
    git("reflog", "expire", "--expire=now", "--all", cwd=work)
    git("gc", "-q", "--prune=now", cwd=work)
    git("clean", "-q", "-ffdx", cwd=work)
    left = git("log", "--all", "--format=%H", "--", *PATHSPECS, cwd=work).decode().split()
    if left:
        raise SystemExit(f"{repo}: agent files left in {len(left)} commit(s)")
    return work


def dump(vg: Path, repo: str) -> dict:
    """Candidates at threshold 0 and each reference invariant's places (cached per checkout commit)."""
    head = git("-C", str(vg), "rev-parse", "--short=12", "HEAD").decode().strip()
    cache = home() / "calibration" / repo / f"dump-{head}.json"
    if cache.exists():
        return json.loads(cache.read_text())
    t = tree(repo)
    t0 = time.time()
    h = harvest(vg, t, 0)
    refs = [{**r, "targets": targets(r, t)} for r in reference(repo)]
    out = {"repo": repo, "vg": head, "seconds": round(time.time() - t0), "read": h["read"], "candidates": h["candidates"], "refs": refs}
    cache.write_text(json.dumps(out))
    return out


def evaluate(d: dict, bonus: dict) -> dict:
    cands = [{**c, "adj": c["score"] + bonus.get(c["where"], 0)} for c in d["candidates"]]
    clears = [c for c in cands if c["adj"] >= THRESHOLD]
    in_reach = [r for r in d["refs"] if reached(r["targets"], cands)]
    caught = [r for r in in_reach if reached(r["targets"], clears)]
    real = [c for c in clears if any(reached(r["targets"], [c]) for r in d["refs"])]
    return {"reach": len(in_reach), "caught": len(caught), "cleared": len(clears), "real": len(real),
            "by_where": {w: sum(1 for c in clears if c["where"] == w) for w in sorted({c["where"] for c in clears})},
            "caught_ids": [r["id"] for r in caught], "reach_ids": [r["id"] for r in in_reach]}


def f1(rec, prec):
    return 0.0 if rec + prec == 0 else 2 * rec * prec / (rec + prec)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vg", type=Path, required=True)
    ap.add_argument("--repos", default=",".join(CALIBRATION))
    ap.add_argument("--apply", default=None, help="COMMENT,COMMIT: one setting, already chosen")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    repos = a.repos.split(",")
    if HELD_OUT in repos and not a.apply:
        raise SystemExit("hono is held out: it is measured once, with --apply and the setting chosen on the others")
    dumps = [dump(a.vg, r) for r in repos]
    for d in dumps:
        print(f"{d['repo']}: read {d['read']}, {len(d['candidates'])} candidates at 0, {len(d['refs'])} invariants ({d['seconds']} s)")
    settings = [tuple(map(int, a.apply.split(",")))] if a.apply else [(cb, mb) for cb in GRID for mb in GRID]
    rows = []
    for cb, mb in settings:
        per = [evaluate(d, {"comment": cb, "commit": mb}) for d in dumps]
        reach, caught = sum(p["reach"] for p in per), sum(p["caught"] for p in per)
        cleared, real = sum(p["cleared"] for p in per), sum(p["real"] for p in per)
        rec = caught / reach if reach else 0.0
        prec = real / cleared if cleared else 0.0
        rows.append({"comment": cb, "commit": mb, "recall": rec, "precision": prec, "f1": f1(rec, prec), "caught": caught, "reach": reach,
                     "cleared": cleared, "real": real, "per_repo": {d["repo"]: p for d, p in zip(dumps, per)}})
    best = sorted(rows, key=lambda r: (-r["f1"], r["cleared"]))[0]
    if a.json:
        print(json.dumps({"rows": rows, "chosen": best}, indent=1))
        return
    print(f"\n{'comment':>7} {'commit':>6}  recall            precision (ref-matched)   F1     cleared")
    for r in sorted(rows, key=lambda r: (r["comment"], r["commit"])):
        mark = "  <- chosen" if r is best else ("  (current)" if (r["comment"], r["commit"]) == (0, 0) else "")
        print(f"{r['comment']:>7} {r['commit']:>6}  {r['caught']:>3}/{r['reach']:<3} {r['recall']:.2f}     {r['real']:>3}/{r['cleared']:<5} {r['precision']:.2f}         {r['f1']:.3f}  {r['cleared']:>5}{mark}")
    for repo, p in best["per_repo"].items():
        print(f"  {repo}: caught {p['caught']} of {p['reach']} in reach; cleared {p['cleared']} {p['by_where']}, {p['real']} at a reference place")


if __name__ == "__main__":
    main()
