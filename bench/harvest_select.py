#!/usr/bin/env python3
"""Choose the harvest's per-source score offsets on judged precision at K = 22.
Zero tokens. Pre-registered in bench/hypotheses/h014-autonomous-discovery.md
("The scorer, redesigned", 2026-11-13):

- K = 22: the candidates an agent reads in the 90-line window it took;
- a setting is one integer offset per source (prose, header, docstring,
  comment, commit), each from -3 to +3, added to the harvest's score; it sets
  the order of the list, and the top 22 are what is read;
- a candidate's judged rate is its group's (source x score band <=3, 4-5, 6-7,
  >=8, by the harvest's own score): RULE over RULE plus NOT, UNSURE in neither;
- expected judged precision at 22: the mean rate over a setting's top 22 in
  each repository, averaged over the three; recall at 22: the share of the
  reference invariants in reach that sit in the top 22, matched by place;
- the choice: the highest expected judged precision at 22; ties to the higher
  recall at 22, then to the smaller offsets (sum of absolute values).

  python3 bench/harvest_select.py --verdicts <dir> [--json]
  python3 bench/harvest_select.py --verdicts <dir> --apply P,H,D,C,M --repos honojs__hono --top <out.json>

--verdicts names a folder holding the judged items: judge_<repo>.json with
verdicts_<repo>.jsonl, and judge2/<repo>/{items.json,verdicts.jsonl}.
hono is held out: refused unless --apply names a setting already chosen.
"""

import argparse
import glob
import itertools
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harvest_reach import reached  # noqa: E402
from vgbench.config import home  # noqa: E402

CALIBRATION = ["openai__openai-agents-python", "pydantic__pydantic-ai", "PrefectHQ__fastmcp"]
HELD_OUT = "honojs__hono"
SOURCES = ["prose", "header", "docstring", "comment", "commit"]
K = 22
OFFSETS = range(-3, 4)


THRESHOLD = 5  # the default list shows only what clears it (rule_harvest.ts DEFAULT_MIN)


def tier(c: dict) -> int:
    """rule_sources.ts sourceTier, for these trees: no agent file and no stated rule
    is in them, so prose is tier 2 and every other source tier 3. The list sorts by
    tier FIRST: any prose that clears comes before every header, comment and commit."""
    return 2 if c["where"] == "prose" else 3


def order(adj: int, c: dict) -> tuple:
    """The harvest's own sort (rule_harvest.ts): tier, then score, then file, then line."""
    return (tier(c), -adj, c["file"], c["line"])


def band(s: int) -> str:
    return "<=3" if s <= 3 else "4-5" if s <= 5 else "6-7" if s <= 7 else ">=8"


def key(c: dict) -> str:
    return f"{c['file']}:{c['line']}"


def load_dump(repo: str) -> dict:
    paths = sorted(glob.glob(str(home() / "calibration" / repo / "dump-*.json")))
    if len(paths) != 1:
        raise SystemExit(f"{repo}: expected one dump, found {len(paths)}")
    return json.loads(Path(paths[0]).read_text())


def judged_items(folder: Path, repo: str):
    """(at, verdict) for every item judged for this repository, both rounds."""
    rounds = [(folder / f"judge_{repo}.json", folder / f"verdicts_{repo}.jsonl"),
              (folder / "judge2" / repo / "items.json", folder / "judge2" / repo / "verdicts.jsonl")]
    for items_p, verdicts_p in rounds:
        if not items_p.exists():
            continue
        items = {it["n"]: it for it in json.loads(items_p.read_text())}
        lines = [json.loads(x) for x in verdicts_p.read_text().splitlines() if x.strip()] if verdicts_p.exists() else []
        if len(lines) != len(items):
            raise SystemExit(f"{verdicts_p}: {len(lines)} verdicts for {len(items)} items")
        for v in lines:
            yield items[v["n"]]["at"], v["verdict"]


def rates(folder: Path, dumps: dict) -> dict:
    counts = {}
    for repo, d in dumps.items():
        by_key = {key(c): c for c in d["candidates"]}
        for at, verdict in judged_items(folder, repo):
            c = by_key[at]
            g = (c["where"], band(c["score"]))
            counts.setdefault(g, {"RULE": 0, "NOT": 0, "UNSURE": 0})[verdict] += 1
    return {g: {**n, "rate": n["RULE"] / (n["RULE"] + n["NOT"]) if n["RULE"] + n["NOT"] else None} for g, n in counts.items()}


def top(d: dict, offsets: dict, k: int = K) -> list:
    """The first k of the list the agent reads: what clears the threshold at its
    offset score, in the harvest's own order (tier, score, file, line)."""
    shown = [(c["score"] + offsets.get(c["where"], 0), c) for c in d["candidates"]]
    shown = [(a, c) for a, c in shown if a >= THRESHOLD]
    shown.sort(key=lambda t: order(*t))
    return [c for _, c in shown[:k]]


class Fixed:
    """What no setting changes: each source's best K in the harvest's order, each
    candidate's rate, and which reference invariants in reach it sits at."""

    def __init__(self, d: dict, rate: dict):
        # within one source an offset moves every candidate alike, so only each
        # source's first K in (score, file, line) order can ever be in the top K
        per = {}
        for i, c in enumerate(d["candidates"]):
            per.setdefault(c["where"], []).append((c["score"], i, c))
        self.heads = {w: sorted(xs, key=lambda t: (-t[0], t[2]["file"], t[2]["line"]))[:K] for w, xs in per.items()}
        in_reach = [r for r in d["refs"] if reached(r["targets"], d["candidates"])]
        self.reach = len(in_reach)
        self.info = {}
        for xs in self.heads.values():
            for s, i, c in xs:
                g = rate.get((c["where"], band(c["score"])))
                if g is None or g["rate"] is None:
                    raise SystemExit(f"a candidate that can reach the top {K} has a group with no judged rate: {(c['where'], band(c['score']))}")
                self.info[i] = (g["rate"], {r["id"] for r in in_reach if reached(r["targets"], [c])}, c)

    def measure(self, offsets: dict):
        shown = [(s + offsets.get(w, 0), i) for w, xs in self.heads.items() for s, i, _ in xs]
        head = sorted(((a, i) for a, i in shown if a >= THRESHOLD), key=lambda t: order(t[0], self.info[t[1]][2]))[:K]
        if not head:
            return 0.0, 0, self.reach, 0
        caught = set().union(*(self.info[i][1] for _, i in head))
        # expected real rules among the K slots: a slot the list leaves empty holds none
        return sum(self.info[i][0] for _, i in head) / K, len(caught), self.reach, len(head)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--verdicts", type=Path, required=True)
    ap.add_argument("--repos", default=",".join(CALIBRATION))
    ap.add_argument("--apply", default=None, help="P,H,D,C,M: one setting, already chosen")
    ap.add_argument("--top", type=Path, default=None, help="with --apply: write each repository's top 22 here")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    repos = a.repos.split(",")
    if HELD_OUT in repos and not a.apply:
        raise SystemExit("hono is held out: it is measured once, with --apply and the setting chosen on the others")
    cal = {r: load_dump(r) for r in CALIBRATION}
    rate = rates(a.verdicts, cal)
    if a.apply:
        offsets = dict(zip(SOURCES, map(int, a.apply.split(","))))
        out = {}
        for r in repos:
            d = load_dump(r)
            t = top(d, offsets)
            in_reach = [x for x in d["refs"] if reached(x["targets"], d["candidates"])]
            caught = [x for x in in_reach if reached(x["targets"], t)]
            print(f"{r}: {len(caught)} of {len(in_reach)} in reach sit in the top {K} ({[x['id'] for x in caught]})")
            out[r] = [{"n": i + 1, "at": key(c), "where": c["where"], "quote": c["quote"]} for i, c in enumerate(t)]
        if a.top:
            a.top.write_text(json.dumps(out, indent=1))
        return
    fixed = [Fixed(cal[r], rate) for r in CALIBRATION]
    rows = []
    for combo in itertools.product(OFFSETS, repeat=len(SOURCES)):
        offsets = dict(zip(SOURCES, combo))
        per = [f.measure(offsets) for f in fixed]
        prec = sum(p[0] for p in per) / len(per)
        caught, reach = sum(p[1] for p in per), sum(p[2] for p in per)
        rows.append({"offsets": combo, "precision": prec, "caught": caught, "reach": reach, "recall": caught / reach if reach else 0.0,
                     "size": sum(abs(x) for x in combo), "shown": [p[3] for p in per]})
    rows.sort(key=lambda r: (-round(r["precision"], 12), -r["recall"], r["size"], r["offsets"]))
    best = rows[0]
    zero = next(r for r in rows if r["offsets"] == (0, 0, 0, 0, 0))
    if a.json:
        print(json.dumps({"rates": {f"{g[0]} {g[1]}": v for g, v in sorted(rate.items())}, "chosen": best, "current": zero,
                          "top10": rows[:10], "settings": len(rows)}, indent=1))
        return
    print("group rates (RULE / RULE+NOT):")
    for g in [(s, b) for s in SOURCES for b in ["<=3", "4-5", "6-7", ">=8"]]:
        v = rate.get(g)
        print(f"  {g[0]:>9} {g[1]:>4}  " + (f"{v['RULE']}/{v['RULE'] + v['NOT']} = {v['rate']:.2f}" + (f" (+{v['UNSURE']} unsure)" if v["UNSURE"] else "") if v and v["rate"] is not None else "no judged item"))
    print(f"\n{len(rows)} settings (offsets {', '.join(SOURCES)})")
    for label, r in [("chosen", best), ("current", zero)]:
        print(f"  {label:>8}: {r['offsets']}  precision@{K} {r['precision']:.3f}  recall@{K} {r['caught']}/{r['reach']} ({r['recall']:.2f})  shown {r['shown']}")
    print("  top 10:")
    for r in rows[:10]:
        print(f"    {r['offsets']}  precision {r['precision']:.3f}  recall {r['caught']}/{r['reach']}  shown {r['shown']}")
    rb = max(rows, key=lambda r: (r["caught"], r["precision"]))
    print(f"  best by recall alone: {rb['offsets']}  precision {rb['precision']:.3f}  recall {rb['caught']}/{rb['reach']}")


if __name__ == "__main__":
    main()
