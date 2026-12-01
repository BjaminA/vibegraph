#!/usr/bin/env python3
"""h014's reference sets and the agent's rules, side by side, for the judge.

  python3 bench/discover_refs.py <discovery out dir> --repo d1|hono > pair.json

Reference ("the maintainer rules"): D1, the 128 rules of the D1 task's frozen
constraints.json (all from AGENTS.md); hono, the 37 invariants of
bench/outside/invariants/honojs__hono.md with their own source class. The
agent's side: every rule in the run's constraints.json, whether it was ratified
by the agent (the recall counts only those), its citation and whether it
carries a check.
"""

import argparse
import json
import re
import sys
from pathlib import Path

BENCH = Path(__file__).resolve().parent


def reference(repo: str) -> list:
    if repo == "d1":
        cs = json.loads((BENCH / "corpus" / "d1-guardrail-blocked-message" / "constraints.json").read_text())["constraints"]
        return [{"id": c["id"], "rule": c["text"], "governs": c.get("scope"), "source_class": "agent-file"} for c in cs]
    rows = []
    for line in (BENCH / "outside" / "invariants" / "honojs__hono.md").read_text().splitlines():
        if not re.match(r"^\| I\d\d ", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        rows.append({"id": cells[0], "rule": cells[1], "discovered_in": cells[2], "written_in": cells[3],
                     "source_class": cells[4], "governs": cells[6] if len(cells) > 6 else None})
    return rows


def agent_rules(out: Path) -> list:
    f = out / "vibegraph" / "constraints.json"
    cs = json.loads(f.read_text())["constraints"] if f.exists() else []
    return [{"id": c["id"], "rule": c["text"], "scope": c.get("scope"), "source": c.get("source"),
             "ratified_by_agent": (c.get("ratified") or {}).get("by") == "agent", "cite": c.get("cite"),
             "has_check": bool(c.get("check") or c.get("checks")), "kind": c.get("kind")}
            for c in cs if (c.get("policy") or {}).get("rule") != "describe"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("out", type=Path)
    ap.add_argument("--repo", required=True, choices=["d1", "hono"])
    a = ap.parse_args()
    ref, mine = reference(a.repo), agent_rules(a.out)
    json.dump({"repo": a.repo, "reference": ref, "agent_rules": mine,
               "counts": {"reference": len(ref), "agent_rules": len(mine), "ratified": sum(r["ratified_by_agent"] for r in mine)}},
              sys.stdout, indent=2)


if __name__ == "__main__":
    main()
