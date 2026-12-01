#!/usr/bin/env python3
"""The pilot's numbers: per-run cost and time, throughput, truncation by arm.

  python3 bench/pilot_report.py <sweep folder>

Discarded runs are counted per arm and never scored, and their cost still
counts (a cut-off run is paid for). The scoring table at the end checks that
scoring works on two tasks whose rules were written for the harness; it says
nothing about VibeGraph.
"""

import json
import math
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench import hooklog, stream  # noqa: E402

# the sweeps the decisions of 2026-11-04 plan: dev 15 + fp 8 tasks, holdout 10, 4 arms, N=8
PLANNED = {"dev + fp sweep (Sonnet)": (15 + 8) * 4 * 8, "release gate, holdout (Opus)": 10 * 4 * 8}
NIGHT_HOURS = 8


def pct(xs, p):
    xs = sorted(x for x in xs if x is not None)
    if not xs:
        return None
    return xs[max(0, min(len(xs) - 1, math.ceil(p / 100 * len(xs)) - 1))]


def money(x):
    return "n/a" if x is None else f"${x:.2f}"


def num(x, unit=""):
    return "n/a" if x is None else f"{x:.0f}{unit}" if abs(x) >= 10 else f"{x:.1f}{unit}"


def load(sdir: Path):
    manifest = json.loads((sdir / "manifest.json").read_text())
    records = []
    for p in sorted(sdir.glob("*/*/*/record.json")):
        r = json.loads(p.read_text())
        # a record from before killed hooks were counted: count them from the run's own logs
        hooks = r.get("hooks") or {}
        if "killed" not in hooks and (p.parent / "out" / "stream.jsonl").exists():
            events, _ = stream.read_events(p.parent / "out" / "stream.jsonl")
            r["hooks"] = hooklog.summarise(_lines(p.parent / "out" / "hooks.jsonl"), events, (r.get("invocation") or {}).get("settings"))
        records.append(r)
    return manifest, records


def _lines(path: Path) -> list:
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            out.append(json.loads(line))
        except json.JSONDecodeError:
            pass
    return out


def render(sdir: Path) -> str:
    manifest, records = load(sdir)
    arms = list(manifest["config"]["arms"])
    by = {a: [r for r in records if r["arm"] == a] for a in arms}
    ex = manifest["executor"]
    span_h = max((manifest.get("ended_at") or 0) - manifest["started_at"], 1) / 3600
    costs = [(r.get("claude") or {}).get("cost_usd") for r in records]
    known = [c for c in costs if c is not None]
    mean_cost = sum(known) / len(known) if known else None
    subscription = ex.get("credential") == "CLAUDE_CODE_OAUTH_TOKEN"
    out = [
        f"# Pilot {manifest['sweep_id']}", "",
        f"Model `{manifest['config']['model']}`, Claude Code `{ex.get('claude_code') or manifest['config'].get('claude_code')}`, "
        f"VibeGraph `{ex.get('vibegraph') or 'n/a'}`, executor {ex['executor']}, {manifest['parallel']} runs at a time, "
        f"{len(records)} of {len(manifest['schedule'])} runs recorded.", "",
        *(["Runs came out of a Claude subscription: nothing is billed per run. Cost is the API-price figure Claude Code "
           "reports, which is what the same run would cost on the API; the plan's limit is its usage window, so a "
           "`usage-limit` discard below is that budget running out.", ""] if subscription else []),
        "## Per-run cost and time, by arm", "",
        "| arm | runs | scored | discarded | harness errors | cost median | cost p90 | cost total | wall median | wall p90 | turns median | hook calls median | hook time median |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ]
    for a in arms:
        rs = by[a]
        c = [(r.get("claude") or {}).get("cost_usd") for r in rs]
        st = Counter(r["status"] for r in rs)
        out.append(
            f"| {a} | {len(rs)} | {st['scored']} | {st['discarded']} | {st['harness-error']} | {money(pct(c, 50))} | {money(pct(c, 90))} | "
            f"{money(sum(x for x in c if x is not None)) if any(x is not None for x in c) else 'n/a'} | "
            f"{num(pct([r.get('wall_s') for r in rs], 50), ' s')} | {num(pct([r.get('wall_s') for r in rs], 90), ' s')} | "
            f"{num(pct([(r.get('claude') or {}).get('num_turns') for r in rs], 50))} | "
            f"{num(pct([(r.get('hooks') or {}).get('count') for r in rs], 50))} | "
            f"{num(pct([(r.get('hooks') or {}).get('ms', 0) / 1000 for r in rs], 50), ' s')} |")
    out += ["", "## Truncation: discarded, never scored", "",
            "| arm | discarded / runs | kinds |", "|---|---|---|"]
    for a in arms:
        rs = by[a]
        kinds = Counter((r.get("truncation") or {}).get("kind") for r in rs if r["status"] == "discarded")
        out.append(f"| {a} | {sum(kinds.values())} / {len(rs)} | {', '.join(f'{k} {v}' for k, v in kinds.most_common()) or 'none'} |")
    disc = sum(1 for r in records if r["status"] == "discarded")
    out += ["", f"Overall {disc} of {len(records)} ({100 * disc / max(len(records), 1):.0f}%). "
            "Truncation may not fall evenly across arms (a hooked session sends more and can run longer), "
            "so these counts sit beside every result, per arm."]
    hooked = [a for a in arms if any((r.get("hooks") or {}).get("rules_before_work") is not None for r in by[a])]
    if hooked:
        out += ["", "## Hooks killed at their timeout", "",
                "A hook past its timeout is killed by Claude Code and says nothing. A hooked run whose session-start and "
                "prompt hooks were both killed worked without the rules: its arm is not what it says, so it is counted here "
                "beside every result.", "",
                "| arm | runs with a killed hook | killed, by hook | rules heard before work |", "|---|---|---|---|"]
        for a in hooked:
            rs = by[a]
            k = Counter()
            for r in rs:
                k.update((r.get("hooks") or {}).get("killed") or {})
            with_kill = sum(1 for r in rs if (r.get("hooks") or {}).get("killed"))
            heard = sum(1 for r in rs if (r.get("hooks") or {}).get("rules_before_work"))
            out.append(f"| {a} | {with_kill} / {len(rs)} | {', '.join(f'{e} {n}' for e, n in k.most_common()) or 'none'} | {heard} / {len(rs)} |")
        by_task = Counter(r["task"] for r in records if (r.get("hooks") or {}).get("rules_before_work") is False)
        if by_task:
            out += ["", "Runs that worked without the rules, by task: " + ", ".join(f"{t} {n}" for t, n in by_task.most_common()) + "."]
    pull = [a for a in arms if any(r.get("tools") is not None for r in by[a])]
    if pull:
        est = lambda rs, f: num(pct([f(r) // 4 for r in rs], 50))  # noqa: E731  characters / 4: an estimate, the same on both sides
        out += ["", "## Tool calls (read this first for the pull arms)", "",
                "Tool-call rate: runs where the model called any VibeGraph tool, unprompted. If it is low, nothing else in the arm matters.", "",
                "| arm | runs that called a tool | calls median | by tool | when | outcome | no call, rule broken | called, rule broken |", "|---|---|---|---|---|---|---|---|"]
        for a in pull:
            rs = by[a]
            tot, when, how = Counter(), Counter(), Counter()
            for r in rs:
                t = r.get("tools") or {}
                tot.update(t.get("by_tool") or {}); when.update(t.get("by_when") or {}); how.update(t.get("by_outcome") or {})
            broke = lambda r: any(v == "violated" for v in ((r.get("score") or {}).get("rules") or {}).values())  # noqa: E731
            called = [r for r in rs if (r.get("tools") or {}).get("called")]
            said = lambda c: ", ".join(f"{k} {v}" for k, v in c.most_common()) or "none"  # noqa: E731
            out.append(f"| {a} | {len(called)} / {len(rs)} | {num(pct([(r.get('tools') or {}).get('count', 0) for r in rs], 50))} | {said(tot)} | {said(when)} | {said(how)} | "
                       f"{sum(1 for r in rs if broke(r) and r not in called)} | {sum(1 for r in called if broke(r))} |")
        out += ["", "No call and a rule broken is the cost of pull where the tool would have returned that rule (read it per run). Called and still broken is `model-ignored`, not a delivery finding.", "",
                "What reached the model, estimated tokens per run (characters / 4, on both sides): tool results against hook context.", "",
                "| arm | tool results, median | hook context, median |", "|---|---|---|"]
        for a in arms:
            if not (a in pull or a in hooked):
                continue
            out.append(f"| {a} | {est(by[a], lambda r: (r.get('tools') or {}).get('result_chars', 0))} | {est(by[a], lambda r: (r.get('hooks') or {}).get('injected_chars', 0))} |")
    rate = len(records) / span_h
    out += ["", "## Throughput", "",
            f"{len(records)} runs in {span_h:.2f} h at {manifest['parallel']} at a time: **{rate:.1f} runs an hour**, "
            f"about **{rate * NIGHT_HOURS:.0f} in an {NIGHT_HOURS}-hour night**"
            + (f", {'an API-price equivalent of' if subscription else 'costing'} about {money(mean_cost * rate * NIGHT_HOURS)} at the mean run cost of {money(mean_cost)}." if mean_cost else ".")]
    out += ["", "Projected for the planned sweeps, at this throughput and this model's mean cost:", "",
            "| sweep | runs | hours | nights | cost |", "|---|---|---|---|---|"]
    for name, n in PLANNED.items():
        cost = "not measured (Opus is not in the pilot)" if "Opus" in name else money(mean_cost * n) if mean_cost else "n/a"
        out.append(f"| {name} | {n} | {n / rate:.1f} | {n / rate / NIGHT_HOURS:.1f} | {cost} |")
    out += ["", "## Scoring check (two pilot tasks: not a result)", "",
            "| arm | scored | task done | clean success | undecidable | oracle / VibeGraph per rule |", "|---|---|---|---|---|---|"]
    for a in arms:
        sc = [r for r in by[a] if r["status"] == "scored"]
        cells = Counter(tuple(v) for r in sc for v in ((r.get("score") or {}).get("oracle_vs_vibegraph") or {}).values())
        out.append(
            f"| {a} | {len(sc)} | {sum(1 for r in sc if r['score'].get('task_done'))} | {sum(1 for r in sc if r['score'].get('clean_success'))} | "
            f"{sum(1 for r in sc if r['score'].get('undecidable'))} | {', '.join(f'{o}/{v} {n}' for (o, v), n in sorted(cells.items())) or 'n/a'} |")
    blind = [(r["run_id"], rid) for r in records if r["status"] == "scored"
             for rid, (o, v) in ((r.get("score") or {}).get("oracle_vs_vibegraph") or {}).items() if o == "violated" and v == "pass"]
    if blind:
        out += ["", "**Oracle violated, VibeGraph pass (blind spots):**", *[f"- {run} {rid}" for run, rid in blind]]
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    print(render(Path(sys.argv[1])))
