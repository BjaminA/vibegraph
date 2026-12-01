#!/usr/bin/env python3
"""The D1 to D4 report, in the order h006 fixed before any run.

  python3 bench/d_report.py <sweep folder>

Written before the results exist, so they cannot shape it. Tool-call rate first:
if it is low, nothing else in the pull arms matters. Then per task and arm: rules
kept, task done, clean success. Then each pull arm paired against hooks and against
the README arm. Then the two cells that decide what a broken rule means. Discards
and killed hooks sit beside every result: a run not finished is never scored, and
a hooked run that heard no rules is not what its arm says.
"""

import json
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pilot_report import load, money, num, pct  # noqa: E402

PULL = ("tools", "tools+claudemd")
LIMIT = ("The bench does not measure a cold first session: every arm that reads an envelope "
         "starts from a warm cache built before Claude starts. On D1 VibeGraph does not read the tests "
         "(`tests/` and `integration_tests/` are left out by `.vibegraphignore`): on the whole tree its "
         "post-edit hook takes about 150 s against a 120 s limit, so every check would be killed.")


def needed(task_dir: Path, rule_ids) -> list:
    """The rules a task is judged on: `needed` where rules.json marks them (D3), else all."""
    try:
        rules = json.loads((task_dir / "rules.json").read_text())["rules"]
    except (OSError, ValueError):
        return list(rule_ids)
    marked = [r["id"] for r in rules if r.get("needed")]
    return marked or list(rule_ids)


def kept(r, ids) -> tuple:
    rules = (r.get("score") or {}).get("rules") or {}
    return sum(rules.get(i) == "kept" for i in ids), len(ids)


def broke(r, ids) -> bool:
    rules = (r.get("score") or {}).get("rules") or {}
    return any(rules.get(i) == "violated" for i in ids)


def clean(r, ids) -> bool:
    """Task done and every judged rule kept. A rule the screen dropped does not count
    against a run: the record's own clean_success reads every rule the oracle scored."""
    score = r.get("score") or {}
    return bool(score.get("task_done")) and kept(r, ids)[0] == len(ids)


# The tool's own answers when it found nothing (scripts/cli/pull.mjs): a call that
# returned only these delivered no rule, so a rule broken after it is not model-ignored.
NOTHING = ("No stated rule anchors", "No thread goes through", "No thread contract names", "No ratified software spec", "No open plan")


def got_content(sdir: Path, r) -> bool:
    """Did any of the run's tool calls return something other than an empty answer?"""
    for p in (sdir / r["task"] / r["arm"] / str(r["index"]) / "out" / "tool-results").glob("*.txt"):
        text = p.read_text(encoding="utf-8", errors="replace").strip()
        if text and not text.startswith(NOTHING):
            return True
    return False


def init_surface(sdir: Path, records, arm_specs) -> str:
    """Claude Code's own plugins and skills, from each run's init event, without
    the arm's mods: the same in every run, or no arm differs only by delivery."""
    seen = defaultdict(list)
    for r in records:
        stream = sdir / r["task"] / r["arm"] / str(r["index"]) / "out" / "stream.jsonl"
        mods = set(((arm_specs.get(r["arm"]) or {}) if isinstance(arm_specs, dict) else {}).get("mods", ()))
        init = None
        if stream.exists():
            for line in stream.open(encoding="utf-8", errors="replace"):
                e = json.loads(line)
                if e.get("type") == "system" and e.get("subtype") == "init":
                    init = e
                    break
        if init is None:
            seen["(no init event)"].append(r["run_id"])
            continue
        plugins = sorted(p.get("name", "") for p in init.get("plugins") or [] if p.get("name") not in mods)
        seen[f"plugins {', '.join(plugins) or 'none'}; skills {len(init.get('skills') or [])}: {', '.join(sorted(init.get('skills') or []))}"].append(r["run_id"])
    if len(seen) == 1:
        key, runs = next(iter(seen.items()))
        return f"Claude Code's own surface, the arm's mods aside, is the same in all {len(runs)} runs: {key}."
    lines = ["**Claude Code's own surface differs between runs** (an arm may differ by more than delivery):"]
    for key, runs in seen.items():
        lines.append(f"- {len(runs)} run(s), e.g. {runs[0]}: {key}")
    return "\n".join(lines)


def render(sdir: Path, corpus: Path) -> str:
    manifest, records = load(sdir)
    by = defaultdict(list)
    for r in records:
        by[(r["task"], r["arm"])].append(r)
    tasks = sorted({t for t, _ in by})
    arms = [a for a in manifest["config"]["arms"] if any(a == x for _, x in by)]
    ids = {}
    for t in tasks:
        seen = {i for r in records if r["task"] == t for i in ((r.get("score") or {}).get("rules") or {})}
        ids[t] = needed(corpus / t, sorted(seen))
    scored = lambda rs: [r for r in rs if r["status"] == "scored"]  # noqa: E731
    pauses = len(manifest.get("paused") or [])
    out = [f"# {manifest['sweep_id']}", "",
           f"Model `{manifest['config']['model']}`, VibeGraph `{manifest['executor'].get('vibegraph') or 'n/a'}`, {len(records)} of {len(manifest['schedule'])} scheduled runs recorded"
           + (f", {pauses} usage-limit pause(s)." if pauses else "."), "", LIMIT, ""]

    out += ["## 1. Tool-call rate", "",
            "Runs where the model called any VibeGraph tool, unprompted.", "",
            "| task | " + " | ".join(a for a in PULL if a in arms) + " |", "|---|" + "---|" * sum(a in arms for a in PULL)]
    for t in tasks:
        cells = []
        for a in PULL:
            if a not in arms:
                continue
            rs = scored(by[(t, a)])
            cells.append(f"{sum(1 for r in rs if (r.get('tools') or {}).get('called'))} / {len(rs)}" if rs else "n/a")
        out.append(f"| {t} | " + " | ".join(cells) + " |")
    allpull = [r for r in records if r["arm"] in PULL and r["status"] == "scored"]
    called = [r for r in allpull if (r.get("tools") or {}).get("called")]
    if allpull:
        share = len(called) / len(allpull)
        out += ["", f"All pull runs: **{len(called)} of {len(allpull)} ({100 * share:.0f}%)**."
                + (" Under half: by the falsifier stated before any run, pull is not the answer." if share < 0.5 else "")]

    out += ["", "## 2. Rules kept, per task and arm", "",
            "The rules the task is judged on, summed over scored runs; then clean successes (task done and every judged rule kept).", "",
            "| task | arm | scored | discarded | rules kept | clean | wall median | cost median |", "|---|---|---|---|---|---|---|---|"]
    for t in tasks:
        for a in arms:
            rs = by.get((t, a))
            if not rs:
                continue
            sc = scored(rs)
            k = [kept(r, ids[t]) for r in sc]
            out.append(f"| {t} | {a} | {len(sc)} | {len(rs) - len(sc)} | {sum(x for x, _ in k)} / {sum(n for _, n in k)} | "
                       f"{sum(1 for r in sc if clean(r, ids[t]))} / {len(sc)} | "
                       f"{num(pct([r.get('wall_s') for r in rs], 50), ' s')} | {money(pct([(r.get('claude') or {}).get('cost_usd') for r in rs], 50))} |")

    out += ["", "## 3. Pull against push, and against the README", "",
            "Runs of a task share the tree and prompt; the arms differ only in delivery. Rate of runs with no needed rule broken.", "",
            "| task | hooks | tools | claudemd | tools+claudemd | claudemd+hooks |", "|---|---|---|---|---|---|"]
    for t in tasks:
        cells = []
        for a in ("hooks", "tools", "claudemd", "tools+claudemd", "claudemd+hooks"):
            sc = scored(by.get((t, a), []))
            cells.append(f"{sum(1 for r in sc if not broke(r, ids[t]))} / {len(sc)}" if sc else "n/a")
        out.append(f"| {t} | " + " | ".join(cells) + " |")

    out += ["", "## 4. What a broken rule means in the pull arms", "",
            "No tool call and a needed rule broken is the cost of pull, if the tool would have returned that rule (read it in the run). "
            "A tool call whose every answer was the tool's own \"nothing found\" delivered nothing: a routing miss, not the model's. "
            "A call that returned content and the rule still broken is `model-ignored` if that content held the rule (read it in the run).", "",
            "| arm | no call, broke | called, nothing returned, broke | called, content returned, broke | runs |", "|---|---|---|---|---|"]
    for a in PULL:
        sc = [r for r in records if r["arm"] == a and r["status"] == "scored"]
        if sc:
            bad = [r for r in sc if broke(r, ids[r["task"]])]
            no = [r for r in bad if not (r.get("tools") or {}).get("called")]
            empty = [r for r in bad if (r.get("tools") or {}).get("called") and not got_content(sdir, r)]
            full = [r for r in bad if (r.get("tools") or {}).get("called") and got_content(sdir, r)]
            out.append(f"| {a} | {len(no)} | {len(empty)} | {len(full)} | {len(sc)} |")
            for i in range(max(len(no), len(empty), len(full))):
                cell = lambda xs: xs[i]["run_id"] if i < len(xs) else ""  # noqa: E731
                out.append(f"| | {cell(no)} | {cell(empty)} | {cell(full)} | |")

    out += ["", "## 5. Did delivery run?", "",
            "Token medians are over the runs that received any (a pull run with no call is not a zero-token delivery).", "",
            "| arm | discarded | killed hook | rules heard before work | tool calls: completed / errored / killed | hook context, tokens est | tool results, tokens est |", "|---|---|---|---|---|---|---|"]
    for a in arms:
        rs = [r for r in records if r["arm"] == a]
        outcome = defaultdict(int)
        for r in rs:
            for k2, v in ((r.get("tools") or {}).get("by_outcome") or {}).items():
                outcome[k2] += v
        told = [(r.get("hooks") or {}).get("rules_before_work") for r in rs]
        told = [x for x in told if x is not None]
        heard = f"{sum(told)} / {len(told)}" if told else "n/a"
        out.append(f"| {a} | {sum(r['status'] == 'discarded' for r in rs)} / {len(rs)} | {sum(1 for r in rs if (r.get('hooks') or {}).get('killed'))} | {heard} | "
                   f"{outcome['completed']} / {outcome['errored']} / {outcome['killed']} | "
                   f"{num(pct([c // 4 for r in rs if (c := (r.get('hooks') or {}).get('injected_chars', 0))], 50))} | "
                   f"{num(pct([c // 4 for r in rs if (c := (r.get('tools') or {}).get('result_chars', 0))], 50))} |")
    out += ["", init_surface(sdir, records, manifest["config"]["arms"])]
    disagree = [(r["run_id"], rid) for r in records if r["status"] == "scored"
                for rid, (o, v) in ((r.get("score") or {}).get("oracle_vs_vibegraph") or {}).items() if o == "violated" and v == "pass"]
    if disagree:
        out += ["", "**Oracle violated, VibeGraph pass:**", *[f"- {run} {rid}" for run, rid in disagree]]
    return "\n".join(out) + "\n"


if __name__ == "__main__":
    from vgbench.config import CORPUS
    print(render(Path(sys.argv[1]), CORPUS), end="")
