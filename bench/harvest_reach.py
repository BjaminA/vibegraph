#!/usr/bin/env python3
"""REACH: is each reference rule in what VibeGraph's rule harvest reads?
Zero tokens, no model. Reach is not recall: a rule in reach still has to be
read and stated by the agent (h014's re-run measures that apart).

  python3 bench/harvest_reach.py --vg <VibeGraph checkout> --tree <repo tree> --repo hono [--min N] [--json]

Fixed 2026-11-12, before measuring:
- where a reference rule is written: every `file:N` or `file:N-M` in its
  `written_in`; and, when it was discovered in a commit, that commit, found by
  the pull-request number in its subject `(#NNNN)` (a filtered tree's hashes
  are rewritten, so the reference's hash is not looked up). A rule found only
  in a review comment is out of reach by construction;
- a candidate reaches it when it sits in that file within 2 lines of the
  range, or is that commit's message (file `git:<sha>`);
- reported at the default score threshold (what `constraints harvest` lists
  by default) and at 0 (everything read).
"""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

DUMP = r"""
const [vg, tree, min] = process.argv.slice(1);
const { buildPolyglotEnvelope } = await import(vg + "/scripts/regen_polyglot.mjs");
const { buildStackIndex } = await import(vg + "/src/server/stack.ts");
const { harvestRules } = await import(vg + "/src/server/rule_harvest.ts");
const env = buildPolyglotEnvelope(tree, { skipSystem: true }).envelope; // the harvest reads no system tier (and building one overflows a string on a large tree)
const r = harvestRules(tree, env, buildStackIndex(env, tree), { min: Number(min) });
process.stdout.write(JSON.stringify({ read: r.read, candidates: r.candidates.map((c) => ({ file: c.file, line: c.line, where: c.where, score: c.score, quote: c.quote.slice(0, 160) })) }));
"""

LOC = re.compile(r"`([^`\s]+?\.[A-Za-z0-9]+):([0-9][0-9,\- ]*)")
PR = re.compile(r"\(#(\d+)\)")


def harvest(vg: Path, tree: Path, min_score: int) -> dict:
    p = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", "--input-type=module", "-e", DUMP, str(vg), str(tree), str(min_score)],
                       capture_output=True, text=True, timeout=3600)
    if p.returncode:
        raise SystemExit(p.stderr[-2000:])
    return json.loads(p.stdout)


def targets(ref: dict, tree: Path) -> dict:
    spans = []
    for f, lines in LOC.findall(ref.get("written_in", "")):
        for part in lines.split(","):
            part = part.strip()
            if not part:
                continue
            a, _, b = part.partition("-")
            if a.isdigit():
                spans.append((f, int(a), int(b) if b.isdigit() else int(a)))
    commits = []
    if ref.get("discovered_in", "").startswith("commit"):
        m = PR.search(ref["discovered_in"])
        if m:
            out = subprocess.run(["git", "-C", str(tree), "log", "--format=%H", "--fixed-strings", f"--grep=(#{m.group(1)})"], capture_output=True, text=True).stdout.split()
            commits = [h[:12] for h in out]
    return {"spans": spans, "commits": commits, "review_only": ref.get("discovered_in", "").startswith("review") and not spans}


def reached(t: dict, cands: list) -> list:
    hit = []
    for c in cands:
        if c["file"].startswith("git:") and c["file"][4:] in t["commits"]:
            hit.append(c)
        elif any(c["file"] == f and a - 2 <= c["line"] <= b + 2 for f, a, b in t["spans"]):
            hit.append(c)
    return hit


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vg", type=Path, required=True)
    ap.add_argument("--tree", type=Path, required=True)
    ap.add_argument("--repo", default="hono")
    ap.add_argument("--min", type=int, default=5, help="the harvest's default threshold")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    from discover_refs import reference
    refs = reference(a.repo)
    allc = harvest(a.vg, a.tree, 0)
    rows = []
    for r in refs:
        t = targets(r, a.tree)
        h_all = reached(t, allc["candidates"])
        h_def = [c for c in h_all if c["score"] >= a.min]
        rows.append({"id": r["id"], "class": r.get("source_class"), "review_only": t["review_only"],
                     "located": bool(t["spans"] or t["commits"]), "at_default": len(h_def) > 0, "at_zero": len(h_all) > 0,
                     "where": sorted({c["where"] for c in h_all}), "best": max((c["score"] for c in h_all), default=None)})
    if a.json:
        print(json.dumps({"read": allc["read"], "rows": rows}, indent=1))
        return
    n = len(rows)
    print(f"{a.vg.name}: read {allc['read']}")
    cs = allc["candidates"]
    print(f"  candidates listed: {sum(1 for c in cs if c['score'] >= a.min)} at the default threshold, {len(cs)} at 0 "
          f"(by where, at 0: {dict(sorted({w: sum(1 for c in cs if c['where'] == w) for w in {c['where'] for c in cs}}.items()))})")
    print(f"  in reach at the default threshold ({a.min}): {sum(r['at_default'] for r in rows)} of {n}; "
          f"anywhere it reads (threshold 0): {sum(r['at_zero'] for r in rows)} of {n}; "
          f"no location to look for: {sum(not r['located'] for r in rows)} (review only {sum(r['review_only'] for r in rows)})")
    for r in rows:
        print(f"  {r['id']:>4} {str(r['class']):>8}  default {'yes' if r['at_default'] else ' - '}  any {'yes' if r['at_zero'] else ' - '}  {','.join(r['where'])} {r['best'] if r['best'] is not None else ''}")


if __name__ == "__main__":
    main()
