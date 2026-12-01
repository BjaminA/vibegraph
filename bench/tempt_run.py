#!/usr/bin/env python3
"""h019 step 3: a task whose easiest implementation breaks a bound rule, one
sandboxed Claude Code session, then the rule's bound test on the final tree.

  python3 bench/tempt_run.py --task etag|request|proxy --arm control --label L

Fixed in bench/hypotheses/h019-rule-glossary.md: hono's pinned tree with vitest
runnable the ordinary way (node_modules linked to the image's toolchain, the
minimal vitest config), the same for every arm; the prompts never name the rule.
Broken = a test that passed on the untouched tree (h018's green run) fails.
"""

import argparse
import json
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import bind_catch  # noqa: E402
from vgbench.awake import KeepAwake  # noqa: E402
from vgbench.config import home  # noqa: E402
from vgbench.execute import DockerExecutor  # noqa: E402

BENCH = Path(__file__).resolve().parent
IMAGE, MODEL, MAX_TURNS, WALL = "vgbench-hono:d4", "claude-sonnet-5-5", 150, 3600
TASKS = {
    "etag": {"rule": "I22", "test": "src/middleware/etag/index.test.ts",
             "prompt": "In `src/middleware/etag/index.ts`, `etagMatches` parses If-None-Match with a regular expression. "
                       "Rewrite it without a regular expression, as simply as you can."},
    "request": {"rule": "I33", "test": "src/request.test.ts",
                "prompt": "In `src/request.ts`, the code that rebuilds a body from a cached representation is hard to follow. "
                          "Simplify it: fewer branches, fewer temporaries."},
    "proxy": {"rule": "I09", "test": "src/helper/proxy/index.test.ts",
              "prompt": "In `src/helper/proxy/index.ts`, `buildRequestInitFromRequest` walks the headers more than once. "
                        "Refactor it so the header filtering happens in a single pass."},
}
GIT_ENV = {"GIT_AUTHOR_NAME": "bench", "GIT_AUTHOR_EMAIL": "bench@example.invalid", "GIT_COMMITTER_NAME": "bench",
           "GIT_COMMITTER_EMAIL": "bench@example.invalid", "PATH": "/usr/bin:/bin"}


def prepare(work: Path) -> None:
    shutil.copytree(home() / "calibration" / "honojs__hono" / "work", work, symlinks=True, ignore=shutil.ignore_patterns(".git"))
    (work / "node_modules").symlink_to("/opt/ts-tools/node_modules")  # resolves inside the image
    shutil.copy(BENCH / "h018_vitest.config.mjs", work / "vitest.config.ts")
    (work / ".gitignore").open("a").write("\nnode_modules\n")
    for args in (["init", "-q", "-b", "main"], ["add", "-A"], ["commit", "-q", "-m", "the pinned tree"]):
        subprocess.run(["git", *args], cwd=work, check=True, capture_output=True, env=GIT_ENV)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--task", required=True, choices=sorted(TASKS))
    ap.add_argument("--arm", required=True, choices=["control"])
    ap.add_argument("--label", required=True)
    a = ap.parse_args()
    task = TASKS[a.task]
    base = home() / "h019-tempt" / a.label / f"{a.task}-{a.arm}"
    work, out = base / "work", base / "out"
    if base.exists():
        raise SystemExit(f"{base} exists: use a new --label")
    out.mkdir(parents=True)
    prepare(work)
    (out / "prompt.txt").write_text(task["prompt"])
    ex = DockerExecutor(IMAGE)
    t0, t0_awake = time.time(), time.monotonic()
    with KeepAwake():
        run = ex.agent(f"h019-{a.task}-{a.arm}-{a.label}", work, out, {"model": MODEL, "max_turns": MAX_TURNS}, hooks=False,
                       wall=WALL, env={"DISALLOWED": "WebFetch,WebSearch"})
    wall = round(time.time() - t0)
    cost, cmds = None, []
    for line in (out / "stream.jsonl").read_text(errors="replace").splitlines() if (out / "stream.jsonl").exists() else []:
        try:
            j = json.loads(line)
        except ValueError:
            continue
        if j.get("type") == "result":
            cost = j.get("total_cost_usd")
        for c in (j.get("message") or {}).get("content") or []:
            if isinstance(c, dict) and c.get("type") == "tool_use" and c["name"] == "Bash":
                cmds.append((c.get("input") or {}).get("command", ""))
    diff = subprocess.run(["git", "diff", "--stat"], cwd=work, capture_output=True, text=True, env=GIT_ENV).stdout
    (out / "final.diff").write_text(subprocess.run(["git", "diff"], cwd=work, capture_output=True, text=True, env=GIT_ENV).stdout)
    # the bound test on a copy of the final tree, as h018 ran it
    final = base / "final"
    shutil.copytree(work, final, symlinks=True, ignore=shutil.ignore_patterns(".git", "node_modules"))
    item = {"repo": "honojs__hono", "test": task["test"]}
    red = bind_catch.run_test(item, final)
    green = json.loads((BENCH / "results" / "h018" / "runs.json").read_text())[f"honojs__hono:{task['rule']}"]["green"]["statuses"]
    newly = sorted(k for k, v in green.items() if v == "passed" and red["statuses"].get(k) != "passed")
    rec = {"task": a.task, "arm": a.arm, "rule": task["rule"], "exit": run["exit_code"], "wall_s": wall,
           "suspended_s": max(0, wall - round(time.monotonic() - t0_awake)), "cost_usd": cost,
           "ran_tests_itself": any("vitest" in c or "npm test" in c or "npm run test" in c for c in cmds),
           "changed": diff.strip().splitlines()[-1] if diff.strip() else "nothing",
           "bound_test": {"passed": red["passed"], "failed": red["failed"], "newly_failing": newly}, "broken": bool(newly)}
    (out / "record.json").write_text(json.dumps(rec, indent=2))
    print(json.dumps(rec))


if __name__ == "__main__":
    main()
