#!/usr/bin/env python3
"""Window designs for the rule harvest, measured with no agent (h014 amendment 2).

The window is the first 30,000 characters of the command's output (Claude Code's
Bash output cap), read whole. A candidate is shown when its line is wholly inside
the window with its place and at least 60 characters of its sentence (or all of a
shorter one). An invariant is reached when any candidate at its place is shown.

  python3 bench/harvest_window.py --verdicts <dir>                     designs on the calibration repositories
  python3 bench/harvest_window.py --verdicts <dir> --apply NAME --repos honojs__hono   once, the chosen design

Zero tokens. The groups' judged rates (harvest_select.rates) give each window's
expected judged precision: the mean rate of the candidates shown.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harvest_reach import reached  # noqa: E402
from harvest_select import CALIBRATION, HELD_OUT, band, load_dump, rates  # noqa: E402

WINDOW = 30_000
MIN_SHOWN = 60
HEADER = 400  # the command's own lines above the list (count, what it read, how to state a rule)
LETTER = {"prose": "p", "header": "h", "docstring": "d", "comment": "c", "commit": "m"}
# the judged rates' order of the sources, best first (h014's group table)
SOURCE_RANK = {"comment": 0, "header": 1, "docstring": 2, "commit": 3, "prose": 4}


def tier(c):
    return 2 if c["where"] == "prose" else 3


def orders():
    return {
        # today's harvest order: tier, score, file, line
        "score": lambda c: (tier(c), -c["score"], c["file"], c["line"]),
        # by the judged rates of the sources, then score
        "source": lambda c: (SOURCE_RANK[c["where"]], -c["score"], c["file"], c["line"]),
    }


def place(c):
    return ("commits", c["file"][4:]) if c["file"].startswith("git:") else (c["file"], None)


def lines_of(cands, order, grouped: bool, q: int):
    """[(text, candidate or None)] in output order."""
    ks = orders()[order]
    out = []
    if not grouped:
        for c in sorted(cands, key=ks):
            out.append((f"{c['file']}:{c['line']} {LETTER[c['where']]} {c['quote'][:q]}", c))
        return out
    # grouped: files in the order of their best candidate, a file's candidates by line
    groups = {}
    for c in cands:
        groups.setdefault(place(c)[0], []).append(c)
    for name, cs in sorted(groups.items(), key=lambda kv: min(ks(c) for c in kv[1])):
        out.append((name, None))
        for c in sorted(cs, key=lambda c: (c["file"], c["line"])):
            p = place(c)
            loc = f"{p[1]}:{c['line']}" if p[1] else str(c["line"])
            out.append((f"  {loc} {LETTER[c['where']]} {c['quote'][:q]}", c))
    return out


DESIGNS = {f"{o}-{'grouped' if g else 'flat'}-q{q}": (o, g, q) for o in ("score", "source") for g in (False, True) for q in (60, 100)}


def measure(d, design, rate):
    o, g, q = DESIGNS[design]
    used, shown = HEADER, []
    for text, c in lines_of(d["candidates"], o, g, q):
        used += len(text) + 1
        if used > WINDOW:
            break
        if c is not None:
            shown.append(c)
    in_reach = [r for r in d["refs"] if reached(r["targets"], d["candidates"])]
    caught = [r for r in in_reach if reached(r["targets"], shown)]
    rs = [rate[(c["where"], band(c["score"]))]["rate"] for c in shown if rate.get((c["where"], band(c["score"])), {}).get("rate") is not None]
    return {"shown": len(shown), "of": len(d["candidates"]), "caught": len(caught), "reach": len(in_reach),
            "ids": [r["id"] for r in caught], "precision": sum(rs) / len(rs) if rs else 0.0}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verdicts", type=Path, required=True)
    ap.add_argument("--repos", default=",".join(CALIBRATION))
    ap.add_argument("--apply", default=None)
    a = ap.parse_args()
    repos = a.repos.split(",")
    if HELD_OUT in repos and not a.apply:
        raise SystemExit("hono is held out: measured once, with --apply and the design chosen on the others")
    rate = rates(a.verdicts, {r: load_dump(r) for r in CALIBRATION})
    for design in ([a.apply] if a.apply else DESIGNS):
        per = {r: measure(load_dump(r), design, rate) for r in repos}
        caught, reach = sum(p["caught"] for p in per.values()), sum(p["reach"] for p in per.values())
        print(f"{design:>24}: reach {caught}/{reach}  " + "  ".join(
            f"{r.split('__')[1][:10]} {p['caught']}/{p['reach']} shown {p['shown']}/{p['of']} prec {p['precision']:.2f}" for r, p in per.items()))
        if a.apply:
            for r, p in per.items():
                print(f"  {r}: reached {p['ids']}")


if __name__ == "__main__":
    main()
