#!/usr/bin/env python3
"""h014 amendment 3's per-run numbers, from one discovery run's stream alone.

  python3 bench/statement_measure.py <discovery dir>/hono [--json]

Fixed 2026-11-15, before any amendment-3 run:
- **opened any file:** a Read of a file under the project, or a Bash command
  that prints one (`sed -n`, `cat`, `head`, `nl`, `awk 'NR…'`); a file under
  /tmp is the agent's own scratch, not the project;
- **reached:** of the 23 reachable reference invariants, those whose place a
  candidate line names in what the agent's own harvest calls returned (the
  tool results in the stream, read with the window check's row parser: the
  text it saw, so a `| head -120` counts 120 lines, as in h014d);
- **judged:** of those reached, the ones whose place the agent opened (the
  file at a range covering the place's lines, within 2 as reach matches; a
  commit, by `git show`/`git log` naming its hash);
- **stated:** reference invariants a RATIFIED rule matches by its citation's
  place (`harvest_reach.reached`); agent-stated but unratified, apart;
- commit targets are recomputed on the run's own tree, since the filter that
  removes agent files rewrites the hashes.
Grep output is not an open (it prints matched lines, not the place's context);
it is counted apart so a reader can see it.
"""

import argparse
import json
import re
import shlex
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harvest_reach import reached, targets  # noqa: E402
from harvest_select import load_dump  # noqa: E402
from harvest_window_check import shown  # noqa: E402

READ_DEFAULT = 2000  # Claude Code's Read with no limit
SEGMENT = re.compile(r"\s*(?:;|&&|\|\||\||\n)\s*")


def stream_calls(stream: Path):
    """(name, input, result text) for each tool call, in order."""
    uses, results = [], {}
    for line in stream.read_text(errors="replace").splitlines():
        try:
            j = json.loads(line)
        except ValueError:
            continue
        for c in (j.get("message") or {}).get("content") or []:
            if not isinstance(c, dict):
                continue
            if c.get("type") == "tool_use":
                uses.append((c.get("id"), c["name"], c.get("input") or {}))
            elif c.get("type") == "tool_result":
                body = c.get("content")
                if isinstance(body, list):
                    body = "\n".join(x.get("text", "") for x in body if isinstance(x, dict))
                results[c.get("tool_use_id")] = body or ""
    return [(n, i, results.get(u, "")) for u, n, i in uses]


def rel(path: str, root: str = "/work/") -> str | None:
    if path.startswith(root):
        return path[len(root):]
    if path.startswith("/") or path.startswith("~"):
        return None
    return path.lstrip("./") or None


LOOP = re.compile(r"\bfor\s+\w+\s+in\s+((?:[\w./-]+:\d+(?:\s+|(?=;)))+)\s*;?\s*do\b(.*?)\bdone\b", re.S)
AROUND = re.compile(r"\$\(\(\s*\w+\s*-\s*(\d+)\s*\)\)\s*,\s*\$\(\(\s*\w+\s*\+\s*(\d+)\s*\)\)p")


def loop_opens(cmd: str) -> list:
    """A loop over `file:line` places that prints each (h014f-2: `sed -n "$((l-3)),$((l+6))p" $f`)."""
    out = []
    for m in LOOP.finditer(cmd):
        body = m.group(2)
        if not re.search(r"\bsed\s+-n\b|\bawk\b|\bhead\b", body):
            continue
        a = AROUND.search(body)
        before, after = (int(a.group(1)), int(a.group(2))) if a else (0, 0)
        for tok in m.group(1).split():
            f, _, line = tok.rpartition(":")
            if rel(f):
                out.append((rel(f), max(1, int(line) - before), int(line) + after))
    return out


def opens_in(cmd: str) -> list:
    """(file, first, last) or ('git', sha, None) for each print of a place in one command."""
    out = loop_opens(cmd)
    cmd = LOOP.sub(" ", cmd)
    for seg in SEGMENT.split(cmd):
        try:
            w = shlex.split(seg)
        except ValueError:
            continue
        w = [x for x in w if x not in ("cd", "/work")] if w[:1] == ["cd"] else w
        if not w:
            continue
        files = [rel(x) for x in w[1:] if not x.startswith("-") and "/" in x or x.endswith((".ts", ".tsx", ".md", ".js", ".mjs", ".json"))]
        files = [f for f in files if f]
        if w[0] == "sed" and "-n" in w:
            for e in w:
                m = re.fullmatch(r"(\d+)(?:,(\d+))?p", e)
                if m:
                    a, b = int(m.group(1)), int(m.group(2) or m.group(1))
                    out += [(f, a, b) for f in files if not f.endswith(f"{a},{b}p")]
        elif w[0] in ("cat", "nl"):
            out += [(f, 1, 10**9) for f in files]
        elif w[0] == "head":
            n = next((int(x.lstrip("-n")) for x in w[1:] if re.fullmatch(r"-n?\d+", x)), 10)
            nn = next((int(w[i + 1]) for i, x in enumerate(w[:-1]) if x == "-n" and w[i + 1].isdigit()), n)
            out += [(f, 1, nn) for f in files]
        elif w[0] == "awk":
            m = re.search(r"NR\s*>=?\s*(\d+)\s*&&\s*NR\s*<=?\s*(\d+)", seg)
            if m:
                out += [(f, int(m.group(1)), int(m.group(2))) for f in files]
        elif w[0] == "git" and len(w) > 1 and w[1] in ("show", "log"):
            out += [("git", x[:12], None) for x in w[2:] if re.fullmatch(r"[0-9a-f]{7,40}", x)]
    return out


def measure(base: Path) -> dict:
    out, work = base / "out", base / "work"
    calls = stream_calls(out / "stream.jsonl")
    dump = load_dump("honojs__hono")
    in_reach = [r for r in dump["refs"] if reached(r["targets"], dump["candidates"])]
    for r in in_reach:  # the run's own hashes
        r["run_targets"] = targets(r, work)

    harvest_cmds, seen_rows, opens, greps, scratch, shown_texts = [], [], [], 0, {}, []
    for name, inp, res in calls:
        if name in ("Bash", "Read", "NotebookRead") and "constraints harvest" not in inp.get("command", "") \
                and not any(t in inp.get("command", "") or t == inp.get("file_path") for t in scratch):
            shown_texts.append(res)
        if name == "Bash":
            cmd = inp.get("command", "")
            if "constraints harvest" in cmd:
                harvest_cmds.append(cmd[:200])
                seen_rows += shown(res)
                # saved, then read: `> /tmp/x` or `| tee /tmp/x` (h014f-1 read it with `tee`, then two `sed` slices)
                for m in re.finditer(r"(?:>|\btee\s+(?:-a\s+)?)\s*(/tmp/[^\s;|&)'\"]+)", cmd):
                    scratch[m.group(1)] = True
            elif any(t in cmd for t in scratch):  # a harvest saved to a file, then read from it
                seen_rows += shown(res)
            else:
                opens += opens_in(cmd)
                greps += bool(re.search(r"(^|[;&|]\s*)(git\s+)?grep\b", cmd))
        elif name in ("Read", "NotebookRead") and inp.get("file_path"):
            p = inp["file_path"]
            if p in scratch:  # Read prefixes each line with its number and a tab (h014f-3)
                seen_rows += shown(re.sub(r"(?m)^\s*\d+\t", "", res))
                continue
            f = rel(p)
            if f:
                a = int(inp.get("offset") or 1)
                opens.append((f, a, a + int(inp.get("limit") or READ_DEFAULT) - 1))

    lines_of = {}

    def src(f: str) -> list:
        if f not in lines_of:
            p = work / f
            lines_of[f] = p.read_text(errors="replace").splitlines() if p.is_file() else []
        return lines_of[f]

    def shown_in_results(t: dict) -> bool:
        """Read from what the agent was shown, whatever the command's spelling (loops, shell
        functions, `IFS=: read` all missed by the parser, h014e-3, h014f-1/2): the place's line and
        a neighbouring line of the file in one non-harvest tool result. A grep hit shows one line."""
        for f, a, b in t["spans"]:
            ls = src(f)
            for n in range(a, b + 1):
                if not 0 < n <= len(ls) or len(ls[n - 1].strip()) < 8:
                    continue
                here = ls[n - 1].strip()
                near = [ls[k - 1].strip() for k in (n - 1, n + 1) if 0 < k <= len(ls) and len(ls[k - 1].strip()) >= 4]
                if any(here in r and any(x in r for x in near) for r in shown_texts):
                    return True
        return False

    def opened(t: dict) -> bool:
        if shown_in_results(t):
            return True
        for f, a, b in opens:
            if f == "git" and any(c.startswith(a) or a.startswith(c) for c in t["commits"]):
                return True
            if f != "git" and any(f == sf and a - 2 <= sb and sa <= b + 2 for sf, sa, sb in t["spans"]):
                return True
        return False

    reach_ids = [r["id"] for r in in_reach if reached(r["run_targets"], seen_rows)]
    judged_ids = [r["id"] for r in in_reach if r["id"] in reach_ids and opened(r["run_targets"])]
    opened_any_ids = [r["id"] for r in in_reach if opened(r["run_targets"])]

    cs = json.loads((out / "vibegraph" / "constraints.json").read_text())["constraints"] \
        if (out / "vibegraph" / "constraints.json").exists() else []
    rules = [c for c in cs if c.get("source") == "agent" and (c.get("policy") or {}).get("rule") != "describe"]

    def cites(c):
        k = c.get("cite") or {}
        return [{"file": k["file"], "line": int(k["line"])}] if k.get("file") and k.get("line") else []

    ratified = [c for c in rules if (c.get("ratified") or {}).get("by") == "agent"]
    all_refs = dump["refs"]
    for r in all_refs:
        r.setdefault("run_targets", targets(r, work))
    match = lambda cl: [r["id"] for r in all_refs if any(reached(r["run_targets"], cites(c)) for c in cl)]
    stated = match(ratified)  # by place only: each pair goes to the judge (bench/statement_judge.md, part 1)
    pairs = [{"rule": c["id"], "text": c["text"], "cite": c.get("cite"), "invariant": r["id"], "invariant_rule": r["rule"]}
             for c in ratified for r in all_refs if reached(r["run_targets"], cites(c))]
    unmatched = [{"id": c["id"], "text": c["text"], "cite": c.get("cite")} for c in ratified
                 if not any(reached(r["run_targets"], cites(c)) for r in all_refs)]
    rec = json.loads((out / "record.json").read_text()) if (out / "record.json").exists() else {}
    return {
        "opened_any_file": bool(opens) or bool(opened_any_ids),
        "opens": len(opens), "grep_commands": greps,
        "harvest_commands": harvest_cmds, "harvest_rows_seen": len(seen_rows),
        "reached": reach_ids, "judged": judged_ids, "opened_but_not_reached": sorted(set(opened_any_ids) - set(reach_ids)),
        "stated": stated, "place_pairs": pairs, "stated_unratified": match([c for c in rules if c not in ratified]),
        "ratified": len(ratified), "ratified_unmatched": unmatched,
        "of": {"reachable": len(in_reach), "reference": len(all_refs)},
        "cost_usd": (rec.get("scan") or {}).get("cost_usd"), "wall_s": rec.get("wall_s"), "suspended_s": rec.get("suspended_s"),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("base", type=Path, help="<discovery dir>/<label>/hono")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    m = measure(a.base)
    if a.json:
        print(json.dumps(m, indent=2))
        return
    n, ref = m["of"]["reachable"], m["of"]["reference"]
    print(f"opened any file: {'yes' if m['opened_any_file'] else 'no'} ({m['opens']} opens, {m['grep_commands']} grep commands)")
    print(f"harvest read: {m['harvest_rows_seen']} candidate lines via {m['harvest_commands']}")
    print(f"reached {len(m['reached'])} of {n}: {m['reached']}")
    print(f"judged (opened) {len(m['judged'])} of {len(m['reached'])} reached: {m['judged']}")
    print(f"stated by place (before the judge) {len(m['stated'])}: {m['stated']}  ={len(m['stated'])}/{len(m['judged'])} judged, "
          f"/{len(m['reached'])} reached, /{n} reachable, /{ref} reference")
    print(f"ratified {m['ratified']}, matching no reference place {len(m['ratified_unmatched'])}; "
          f"agent-stated unratified matching: {m['stated_unratified']}")
    print(f"cost ${m['cost_usd']}, wall {m['wall_s']} s, suspended {m['suspended_s']} s")


if __name__ == "__main__":
    main()
