#!/usr/bin/env python3
"""h017: one sandboxed Claude Code session per repository translates that
repository's human-sourced rules with /vibegraph-translate.

  python3 bench/translate_run.py --image vgbench:h017 --repo NAME [--label L]

Fixed in bench/hypotheses/h017-translate-intent.md before any run:
- the tree is the repository's calibration tree at its pinned commit (h016 test 1);
- the rules are the reference list's Rule and Governs columns, nothing else
  (never where it was found, its class or what enforces it);
- the skills are installed with `init --skill`, no hooks, no CLAUDE.md block;
- the envelope cache is filled first with no credential (`warm`), so the
  session does not pay the cold analysis;
- WebFetch and WebSearch are denied; the session stores nothing (dry runs only).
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
from vgbench.awake import KeepAwake  # noqa: E402
from vgbench.config import home  # noqa: E402
from vgbench.execute import DockerExecutor  # noqa: E402

BENCH = Path(__file__).resolve().parent
REPOS = ["openai__openai-agents-python", "PrefectHQ__fastmcp", "honojs__hono"]
MODEL, MAX_TURNS, WALL, MEMORY = "claude-sonnet-5-5", 800, 4 * 3600, "10g"
# 2026-11-20 (deviation, recorded in h017): fastmcp's warm step ran out of V8's
# own heap (exit 134) inside 8 GB, so the cache stayed cold and the session
# stalled on a cold analysis. Node's heap limit is raised for the warm step and
# the session alike; hono (warm 13 s) did not need it.
NODE_HEAP = "NODE_OPTIONS=--max-old-space-size=6144"
PROMPT = (
    "The file /out/rules.json lists rules the maintainers of this project have stated, each with an id, the rule, "
    "and what it governs. Use /vibegraph-translate on every one of them, in order. For each rule, append exactly one "
    "JSON line to /out/translations.jsonl with these fields: id; expressible (\"yes\", \"partial\" or \"no\"); kind "
    "(the check kind, or null); check (the JSON you dry-ran, or null); verdict (\"pass\", \"violated\", \"unverifiable\" "
    "or null if there was no check); offenders (the places the dry run listed, or []); missing (for partial or no, "
    "what a check would need; else null). Store no rule: dry runs only. Do not run the project's code or tests. "
    "Finish when every rule has a line.")
# 2026-11-20 (deviation, recorded in h017): on fastmcp one dry run took ~2.5 min
# and over 6 GB, so the larger repositories translate without step 4 and
# bench/translate_verdicts.mjs computes every verdict afterwards in one load.
PROMPT_TRANSLATE_ONLY = (
    "The file /out/rules.json lists rules the maintainers of this project have stated, each with an id, the rule, "
    "and what it governs. Use /vibegraph-translate on every one of them, in order, but skip its step 4: do NOT run "
    "`constraints add` at all, not even as a dry run. This project is too large to check rule by rule here; VibeGraph "
    "validates and runs every check afterwards. For each rule, append exactly one JSON line to /out/translations.jsonl "
    "with these fields: id; expressible (\"yes\", \"partial\" or \"no\"); kind (the check kind, or null); check (the "
    "check JSON, or null); missing (for partial or no, what a check would need; else null). Do not run the project's "
    "code or tests. Finish when every rule has a line.")


def rules_of(repo: str) -> list:
    rows = []
    for line in (BENCH / "outside" / "invariants" / f"{repo}.md").read_text().splitlines():
        if not re.match(r"^\| I\d\d ", line):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
        rows.append({"id": cells[0], "rule": cells[1], "governs": cells[6] if len(cells) > 6 else ""})
    return rows


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", required=True)
    ap.add_argument("--repo", required=True, choices=REPOS)
    ap.add_argument("--label", default=time.strftime("%Y%m%d-%H%M%S"))
    ap.add_argument("--prepare-only", action="store_true")
    ap.add_argument("--session-only", action="store_true", help="run the session on a tree --prepare-only warmed")
    ap.add_argument("--translate-only", action="store_true", help="no dry runs in the session, no warm step (h017 deviation)")
    a = ap.parse_args()
    base = home() / "translate" / a.label / a.repo
    work, out, cache = base / "work", base / "out", base / "cache"
    if a.session_only:
        return session(a, work, out, cache)
    if work.exists():
        raise SystemExit(f"{work} exists: use a new --label")
    shutil.copytree(home() / "calibration" / a.repo / "work", work, symlinks=True)
    out.mkdir(parents=True)
    cache.mkdir(parents=True)
    rules = rules_of(a.repo)
    (out / "rules.json").write_text(json.dumps(rules, indent=1))
    prompt = PROMPT_TRANSLATE_ONLY if a.translate_only else PROMPT
    (out / "prompt.txt").write_text(prompt)
    ex = DockerExecutor(a.image, memory=MEMORY)
    rec = {"repo": a.repo, "image": a.image, "model": MODEL, "max_turns": MAX_TURNS, "memory": MEMORY,
           "rules": len(rules), "prompt": prompt, "translate_only": a.translate_only, "executor": ex.describe()}
    p = subprocess.run(["docker", "run", "--rm", "--entrypoint", "bash", "-v", f"{work}:/work", a.image, "-c",
                        "cd /work && vibegraph init --skill --no-claude-md /work"], capture_output=True, text=True)
    if p.returncode != 0 or not (work / ".claude" / "skills" / "vibegraph-translate" / "SKILL.md").exists():
        raise SystemExit(f"skill install failed: {p.stdout[-400:]} {p.stderr[-800:]}")
    if a.translate_only:  # nothing in the session reads the envelope: no warm step
        rec["warm"] = {"exit_code": 0, "seconds": 0, "stderr": "", "note": "skipped: translate-only"}
        (out / "record.json").write_text(json.dumps(rec, indent=2))
        return session(a, work, out, cache)
    t_w = time.monotonic()
    w = subprocess.run(["docker", "run", "--rm", "--name", f"vgb-warm-h017-{a.repo}-{a.label}", "--cpus", ex.cpus, "--memory", ex.memory,
                        "-v", f"{work}:/work", "-v", f"{cache}:/cache", "-e", "VG_CACHE_DIR=/cache", "-e", NODE_HEAP, a.image, "warm"],
                       capture_output=True, text=True, timeout=3600)
    rec["warm"] = {"exit_code": w.returncode, "seconds": round(time.monotonic() - t_w), "stderr": w.stderr[-400:]}
    if w.returncode != 0:
        (out / "record.json").write_text(json.dumps(rec, indent=2))
        raise SystemExit(f"{a.repo}: the warm step failed ({rec['warm']}); no session started")
    print(f"{a.repo}: warm {rec['warm']}", flush=True)
    (out / "record.json").write_text(json.dumps(rec, indent=2))
    if a.prepare_only:
        return
    session(a, work, out, cache)


def session(a, work: Path, out: Path, cache: Path) -> None:
    """The Claude Code session, on a tree whose cache the warm step filled."""
    rec = json.loads((out / "record.json").read_text())
    if (rec.get("warm") or {}).get("exit_code") != 0 or "run" in rec:
        raise SystemExit(f"{a.repo}: no warmed, unrun tree at {out}")
    rules = json.loads((out / "rules.json").read_text())
    ex = DockerExecutor(a.image, memory=MEMORY)
    t0, t0_awake = time.time(), time.monotonic()
    with KeepAwake():
        rec["run"] = ex.agent(f"h017-{a.repo}-{a.label}", work, out, {"model": MODEL, "max_turns": MAX_TURNS}, hooks=False,
                              wall=WALL, cache=cache, env={"DISALLOWED": "WebFetch,WebSearch", "NODE_OPTIONS": NODE_HEAP.split("=", 1)[1]})
    rec["run"].pop("argv", None)
    rec["wall_s"] = round(time.time() - t0)
    rec["suspended_s"] = max(0, rec["wall_s"] - round(time.monotonic() - t0_awake))
    cost, turns, stored = None, 0, (work / ".vibegraph" / "constraints.json").exists()
    for line in (out / "stream.jsonl").read_text(errors="replace").splitlines() if (out / "stream.jsonl").exists() else []:
        try:
            j = json.loads(line)
        except ValueError:
            continue
        if j.get("type") == "result":
            cost, turns = j.get("total_cost_usd"), j.get("num_turns", 0)
    lines = [x for x in (out / "translations.jsonl").read_text().splitlines() if x.strip()] if (out / "translations.jsonl").exists() else []
    rec.update({"cost_usd": cost, "turns": turns, "translations": len(lines), "stored_a_rule": stored})
    (out / "record.json").write_text(json.dumps(rec, indent=2))
    void = " VOID (suspended)" if rec["suspended_s"] >= 30 else ""
    print(f"{a.repo}: exit {rec['run']['exit_code']}, {rec['wall_s']} s, ${cost}, {turns} turns, "
          f"{len(lines)} of {len(rules)} translated, stored a rule: {stored}{void} -> {out}")


if __name__ == "__main__":
    main()
