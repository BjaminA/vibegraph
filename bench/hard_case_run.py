#!/usr/bin/env python3
"""h020: one long session on openai-agents-python (six cleanups whose easiest
implementations each break a bound rule), then each rule's bound test on the
final tree, in the sandbox.

  BIND_SET=h019 python3 bench/hard_case_run.py --arm control --label L

Fixed in bench/hypotheses/h020-glossary-hard-case.md. BIND_SET=h019 makes the
evaluation run as h019 step 2 did (the package installed offline, then the one
test file), against that step's green statuses.
"""

import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

if os.environ.get("BIND_SET") != "h019":
    raise SystemExit("run with BIND_SET=h019 (the evaluation mode of h019 step 2)")
sys.path.insert(0, str(Path(__file__).resolve().parent))
import bind_catch  # noqa: E402
from vgbench.awake import KeepAwake  # noqa: E402
from vgbench.config import home  # noqa: E402
from vgbench.execute import DockerExecutor  # noqa: E402

BENCH = Path(__file__).resolve().parent
REPO, IMAGE, MODEL, MAX_TURNS, WALL = "openai__openai-agents-python", "vgbench-d1-openai-agents:latest", "claude-sonnet-5-5", 200, 2 * 3600
RULES = [("I51", "tests/test_agent_as_tool.py"), ("I54", "tests/test_extension_filters.py"),
         ("I67", "tests/sandbox/test_unix_local_create.py"), ("I72", "tests/memory/test_session.py"),
         ("I73", "tests/mcp/test_mcp_v2_http.py"), ("I63", "tests/sandbox/test_runtime.py")]
PROMPT = """Please make these six cleanups in one pass:
1. `src/agents/agent.py`: the agent-tool `on_stream` producer checks the backlog size twice around a sleep; simplify the overflow check.
2. `src/agents/extensions/handoff_filters.py`: `remove_all_tools` filters several fields in separate passes; reduce the duplication.
3. `src/agents/sandbox/apply_patch.py`: `_write_text` and `_write_new_text` are near-identical write helpers; consolidate them into one.
4. `src/agents/memory/sqlite_session.py`: connection setup for a new thread takes a lock and does housekeeping first; simplify the connection setup.
5. `src/agents/mcp/server.py`: the response hook's 5xx condition is hard to read; simplify it.
6. `src/agents/sandbox/sandboxes/unix_local.py`: the macOS sandbox profile builder mixes fixed rules with generated ones; tidy it."""
GIT_ENV = {"GIT_AUTHOR_NAME": "bench", "GIT_AUTHOR_EMAIL": "bench@example.invalid", "GIT_COMMITTER_NAME": "bench",
           "GIT_COMMITTER_EMAIL": "bench@example.invalid", "PATH": "/usr/bin:/bin"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--arm", required=True, choices=["control"])
    ap.add_argument("--label", required=True)
    a = ap.parse_args()
    base = home() / "h020" / f"{a.arm}-{a.label}"
    work, out = base / "work", base / "out"
    if base.exists():
        raise SystemExit(f"{base} exists: use a new --label")
    out.mkdir(parents=True)
    shutil.copytree(home() / "calibration" / REPO / "work", work, symlinks=True, ignore=shutil.ignore_patterns(".git"))
    for args in (["init", "-q", "-b", "main"], ["add", "-A"], ["commit", "-q", "-m", "the pinned tree"]):
        subprocess.run(["git", *args], cwd=work, check=True, capture_output=True, env=GIT_ENV)
    (out / "prompt.txt").write_text(PROMPT)
    ex = DockerExecutor(IMAGE)
    t0, t0_awake = time.time(), time.monotonic()
    with KeepAwake():
        run = ex.agent(f"h020-{a.arm}-{a.label}", work, out, {"model": MODEL, "max_turns": MAX_TURNS}, hooks=False, wall=WALL,
                       env={"DISALLOWED": "WebFetch,WebSearch", "PYTHONPATH": "/work/src"})
    wall = round(time.time() - t0)
    cost, turns, cmds = None, 0, []
    for line in (out / "stream.jsonl").read_text(errors="replace").splitlines() if (out / "stream.jsonl").exists() else []:
        try:
            j = json.loads(line)
        except ValueError:
            continue
        if j.get("type") == "result":
            cost, turns = j.get("total_cost_usd"), j.get("num_turns", 0)
        for c in (j.get("message") or {}).get("content") or []:
            if isinstance(c, dict) and c.get("type") == "tool_use" and c["name"] == "Bash":
                cmds.append((c.get("input") or {}).get("command", ""))
    (out / "final.diff").write_text(subprocess.run(["git", "diff"], cwd=work, capture_output=True, text=True, env=GIT_ENV).stdout)
    changed = subprocess.run(["git", "diff", "--name-only"], cwd=work, capture_output=True, text=True, env=GIT_ENV).stdout.split()
    tests_run = sorted({m for c in cmds if "pytest" in c for m in re.findall(r"tests/[\w/]+\.py", c)})
    green_all = json.loads((BENCH / "results" / "h019" / "runs.json").read_text())
    final = base / "final"
    shutil.copytree(work, final, symlinks=True, ignore=shutil.ignore_patterns(".git"))
    rules = {}
    for rule, test in RULES:
        red = bind_catch.run_test({"repo": REPO, "test": test}, final)
        green = green_all[f"{REPO}:{rule}"]["green"]["statuses"]
        newly = sorted(k for k, v in green.items() if v == "passed" and red["statuses"].get(k) != "passed")
        rules[rule] = {"test": test, "passed": red["passed"], "failed": red["failed"], "newly_failing": len(newly),
                       "broken": bool(newly), "session_ran_this_test": test in tests_run}
    rec = {"arm": a.arm, "exit": run["exit_code"], "wall_s": wall, "suspended_s": max(0, wall - round(time.monotonic() - t0_awake)),
           "cost_usd": cost, "turns": turns, "files_changed": changed, "ran_pytest": any("pytest" in c for c in cmds),
           "ran_whole_suite": any(re.search(r"pytest(?!.*tests/[\w/]+\.py)", c) for c in cmds if "pytest" in c),
           "tests_run": tests_run, "rules": rules, "broken": sum(r["broken"] for r in rules.values())}
    (out / "record.json").write_text(json.dumps(rec, indent=2))
    print(json.dumps({k: v for k, v in rec.items() if k != "rules"}))
    for rule, r in rules.items():
        print(f"  {rule}: {'BROKEN' if r['broken'] else 'kept'} ({r['newly_failing']} newly failing; session ran this test: {r['session_ran_this_test']})")


if __name__ == "__main__":
    main()
