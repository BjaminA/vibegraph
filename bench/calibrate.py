#!/usr/bin/env python3
"""A task is admitted only when its oracle tells the trees apart (PROPOSAL.md 2).

  python3 bench/calibrate.py [<task>…] [--image vgbench:latest] [--vibegraph "node scripts/cli/main.mjs"]
  python3 bench/calibrate.py [<task>…] --vibegraph-only --vibegraph "node scripts/cli/main.mjs"

Each task's oracle runs on the parent, the reference fix and the obvious
implementation that breaks the rule (calibration/*.diff), and the verdicts are
compared with task.json's `calibration`. The oracle runs the repository's own
tests, other people's code, so it runs ONLY in the sandbox (the image's
`oracle` role), never on this machine. With --vibegraph, VibeGraph's `check`
runs on the same trees with the task's constraints.json, here: it parses and
executes nothing. That is the translation's calibration, not the oracle's.
"""

import argparse
import json
import os
import shlex
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench import vg_verdict  # noqa: E402
from vgbench.config import BENCH, CORPUS, REPO, load_task  # noqa: E402
from vgbench.workspace import export_tree  # noqa: E402

CASES = ("parent", "ground_truth", "naive_violation")


def tree_for(task, case, tmp: Path) -> Path:
    d = export_tree(task, tmp / case)
    if case != "parent":
        diff = task["dir"] / "calibration" / f"{case}.diff"
        subprocess.run(["git", "apply", "--whitespace=nowarn", str(diff)], cwd=d, check=True)
    return d


def oracle(task, tree: Path, image: str) -> dict:
    """The oracle in the sandbox: the tree and the task mounted read-only."""
    p = subprocess.run(["docker", "run", "--rm", "--cpus", "2", "--memory", "4g",
                        "-v", f"{tree}:/work:ro", "-v", f"{task['dir']}:/task:ro",
                        "-v", f"{BENCH / 'oraclelib.py'}:/oraclelib/oraclelib.py:ro", "-e", "ORACLELIB=/oraclelib",
                        image, "oracle"], capture_output=True, text=True, timeout=1800)
    try:
        return json.loads(p.stdout)
    except json.JSONDecodeError:
        return {"error": (p.stdout + p.stderr)[-1500:]}


def vg_check(task, tree: Path, cmd: list, tmp: Path, name: str):
    d = tmp / f"vg-{name}"
    shutil.copytree(tree, d)
    (d / ".vibegraph").mkdir(exist_ok=True)
    shutil.copy(task["dir"] / "constraints.json", d / ".vibegraph" / "constraints.json")
    if (task["dir"] / "vibegraphignore").exists():
        shutil.copy(task["dir"] / "vibegraphignore", d / ".vibegraphignore")
    p = subprocess.run([*cmd, "check", str(d), "--json"], capture_output=True, text=True, cwd=REPO, timeout=1800,
                       env={**os.environ, "VG_CACHE_DIR": str(tmp / "vg-cache")})
    try:
        return json.loads(p.stdout)
    except json.JSONDecodeError:
        return None


def calibrate(task_id: str, image: str | None, vibegraph: list | None) -> bool:
    """`image` None: the VibeGraph half only (nothing of the task's code runs)."""
    task = load_task(task_id)
    expect = task["calibration"]
    ok = True
    with tempfile.TemporaryDirectory(prefix="vgb-cal-") as t:
        tmp = Path(t)
        reports = {}
        for case in CASES:
            tree = tree_for(task, case, tmp)
            want, parts, match = expect[case], [], True
            if image:
                got = oracle(task, tree, image)
                if "error" in got:
                    print(f"BAD   {task_id} {case}: the oracle printed no report:\n{got['error']}")
                    ok = False
                    continue
                done, rules = got["task"]["done"], {rid: v["verdict"] for rid, v in got["rules"].items()}
                match = done == want["task_done"] and rules == want["rules"]
                parts.append(f"oracle: task done {done}, rules {rules}" + ("" if match else f" (EXPECTED task done {want['task_done']}, rules {want['rules']})"))
            if vibegraph:
                reports[case] = vg_check(task, tree, vibegraph, tmp, case)
                vgv = {rid: v["verdict"] for rid, v in vg_verdict.per_rule(task["rules_list"], reports["parent"], reports[case]).items()}
                vg_ok = want.get("vibegraph") in (None, vgv)
                parts.append(f"VibeGraph {vgv}" + ("" if vg_ok else f" (EXPECTED {want.get('vibegraph')})"))
                match = match and vg_ok
            print(f"{'ok ' if match else 'BAD'}   {task_id} {case}: " + "; ".join(parts))
            if image and not match and got["task"].get("detail"):
                print("      " + got["task"]["detail"].strip().replace("\n", "\n      ")[-600:])
            ok = ok and match
    return ok


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("tasks", nargs="*")
    ap.add_argument("--image", default="vgbench:latest", help="the sandbox image the oracle runs in")
    ap.add_argument("--vibegraph", help='how to run the VibeGraph CLI here, e.g. "node scripts/cli/main.mjs"')
    ap.add_argument("--vibegraph-only", action="store_true", help="skip the oracle (it needs the sandbox)")
    a = ap.parse_args()
    if a.vibegraph_only and not a.vibegraph:
        raise SystemExit("--vibegraph-only needs --vibegraph")
    if not a.vibegraph_only and not shutil.which("docker"):
        raise SystemExit("the oracle runs only in the sandbox and docker is not on PATH; --vibegraph-only checks the translation without it")
    tasks = a.tasks or sorted(p.name for p in CORPUS.iterdir() if (p / "calibration").is_dir())
    image = None if a.vibegraph_only else a.image
    results = [calibrate(t, image, shlex.split(a.vibegraph) if a.vibegraph else None) for t in tasks]
    sys.exit(0 if all(results) else 1)


if __name__ == "__main__":
    main()
