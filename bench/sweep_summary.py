#!/usr/bin/env python3
"""Summarise every scored bench run into one committed file.

The run records (`record.json`, one per run) live outside the repository, in
the harness's output folder, because they hold whole transcripts. This writes
the numbers the hypothesis files and the paper cite, per sweep, task and arm:
runs scored, the model id, task done, each rule kept, clean (as the harness
scored it), and cost and wall time. Counts and costs only: no prompt, answer,
diff or path.

  python3 bench/sweep_summary.py [SWEEPS_DIR] [--out bench/results/sweeps.json]
"""
import argparse, glob, json, os, statistics as st
from collections import Counter, defaultdict

ap = argparse.ArgumentParser()
ap.add_argument("sweeps", nargs="?", default=os.path.expanduser("~/.cache/vibegraph-bench/sweeps"))
ap.add_argument("--out", default="bench/results/sweeps.json")
a = ap.parse_args()

cells = defaultdict(list)
for p in sorted(glob.glob(f"{a.sweeps}/*/*/*/*/record.json")):
    r = json.load(open(p))
    if r.get("status") != "scored":
        continue
    cells[(r["sweep_id"], r["task"], r["arm"])].append(r)

def med(xs):
    return round(st.median(xs), 4) if xs else None

def mean(xs):
    return round(st.mean(xs), 4) if xs else None

out = []
for (sweep, task, arm), rs in sorted(cells.items()):
    sc = [x.get("score", {}) for x in rs]
    rules = sorted({k for s in sc for k in s.get("rules", {})})
    costs = [x["claude"]["cost_usd"] for x in rs if x.get("claude", {}).get("cost_usd") is not None]
    clean_costs = [x["claude"]["cost_usd"] for x, s in zip(rs, sc)
                   if s.get("clean_success") and x.get("claude", {}).get("cost_usd") is not None]
    out.append({
        "sweep": sweep, "task": task, "arm": arm, "runs": len(rs),
        "model": sorted({x.get("invocation", {}).get("model") for x in rs}),
        "vibegraph": sorted({x.get("invocation", {}).get("vibegraph") for x in rs}),
        "task_done": sum(1 for s in sc if s.get("task_done")),
        "rule_kept": {k: sum(1 for s in sc if s.get("rules", {}).get(k) == "kept") for k in rules},
        # which obligation a broken rule failed first, as the oracle words it (its text up to the first ';')
        "rule_broken_by": {k: dict(sorted(Counter(
            ((x.get("oracle", {}).get("rules", {}).get(k) or {}).get("evidence") or "").split(";")[0].strip()[:120]
            for x, s in zip(rs, sc) if s.get("rules", {}).get(k) not in (None, "kept")).items()))
            for k in rules},
        "clean_success": sum(1 for s in sc if s.get("clean_success")),
        "blocks": sum((x.get("hooks") or {}).get("blocks") or 0 for x in rs),
        "cost_usd": {"total": round(sum(costs), 4), "mean_run": mean(costs), "median_run": med(costs),
                     "per_clean_run": round(sum(costs) / len(clean_costs), 4) if clean_costs else None},
        "wall_s": {"median": med([x["wall_s"] for x in rs if x.get("wall_s") is not None])},
    })

json.dump({"source": "record.json of every scored run; see the docstring", "cells": out},
          open(a.out, "w"), indent=1)
print(f"{len(out)} cells, {sum(c['runs'] for c in out)} runs -> {a.out}")
