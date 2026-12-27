#!/usr/bin/env python3
"""Runs (task, arm) pairs N times, in parallel, into one sweep folder.

  python3 bench/sweep.py --pilot [--parallel 2] [--image vgbench:latest] [--credential subscription|api-key]
      the pilot (Ben, 2026-11-04): 20 runs on the two pilot tasks, every arm,
      to measure per-run cost, throughput and truncation; writes the report
      to bench/results/pilot-<sweep>.md
  python3 bench/sweep.py --tasks a,b [--arms plain,hooks] [--n 8] [--parallel 4]
  --executor local --claude-bin <fake_claude.py>    the harness's own tests only

Sweeps live under $VGBENCH_HOME/sweeps (default ~/.cache/vibegraph-bench).
"""

import argparse
import json
import os
import platform
import random
import sys
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench import warm  # noqa: E402
from vgbench.config import BENCH, home, load_arms, load_task  # noqa: E402
from vgbench.execute import DockerExecutor, LocalExecutor  # noqa: E402
from vgbench.runner import run_one  # noqa: E402
from vgbench.awake import KeepAwake  # noqa: E402

PILOT_TASKS = ("pilot-click-cursor", "pilot-sqlite-markdown")
REPLACEMENT = 100  # a replacement run's index is its original's plus this
MAX_REPLACED = 60


def pilot_schedule(arms) -> list:
    """20 runs: 3 per arm on the first task, 2 per arm on the second, so every
    arm has 5; shuffled with a fixed seed so no arm runs all at one hour."""
    sched = [(PILOT_TASKS[0], a, i) for a in arms for i in range(3)] + [(PILOT_TASKS[1], a, i) for a in arms for i in range(2)]
    random.Random(0).shuffle(sched)
    return sched


def schedule(tasks, arms, n) -> list:
    sched = [(t, a, i) for t in tasks for a in arms for i in range(n)]
    random.Random(0).shuffle(sched)
    return sched


def plan_schedule(path: Path) -> list:
    """A plan file: a list of {tasks, arms, n}, for tasks that differ in arms or N."""
    sched = [(t, a, i) for p in json.loads(path.read_text()) for t in p["tasks"] for a in p["arms"] for i in range(p["n"])]
    random.Random(0).shuffle(sched)
    return sched


def make_executor(a):
    if a.executor == "local":
        return LocalExecutor(a.claude_bin, python=a.python)
    return DockerExecutor(a.image, credential=a.credential)


def resume_state(sdir: Path, executor) -> tuple:
    """A sweep the machine stopped: its manifest, and the runs it still owes.

    The schedule, the config and the image are the original's, or the arms would
    not be paired. A run with a record is done (a discard included: it counts).
    A run folder with no record was cut off mid-run: never scored, so it is moved
    aside, kept, and run again. A usage-limit discard whose replacement had not
    run is owed its replacement."""
    manifest = json.loads((sdir / "manifest.json").read_text())
    was, now = manifest["executor"].get("image_id"), executor.describe().get("image_id")
    if was != now:
        raise SystemExit(f"the sweep ran on image {was} and this one is {now}: a resumed sweep must not mix images")
    sched = [tuple(x) for x in manifest["schedule"]]
    records = {}
    for p in sdir.glob("*/*/*/record.json"):
        r = json.loads(p.read_text())
        records[(r["task"], r["arm"], r["index"])] = r
    owed = [s for s in sched if s not in records]
    for (t, a, i), r in records.items():
        tr = r.get("truncation") or {}
        if tr.get("truncated") and tr.get("kind") in ("usage-limit", "suspend") and i < REPLACEMENT and (t, a, i + REPLACEMENT) not in records:
            owed.append((t, a, i + REPLACEMENT))
    moved = []
    for t, a, i in owed:
        d = sdir / t / a / str(i)
        if d.exists():
            dest = sdir / "_interrupted" / f"{t}.{a}.{i}.{int(time.time())}"
            dest.parent.mkdir(exist_ok=True)
            d.rename(dest)
            moved.append(str(dest.relative_to(sdir)))
    manifest.setdefault("resumed", []).append({"at": time.time(), "done": len(records), "owed": len(owed), "moved_aside": moved})
    return manifest, owed


def sweep(sched, cfg, executor, parallel: int, out_root: Path | None = None, keep_trees=False, label="", pause_s: float = 0,
          resume: Path | None = None) -> Path:
    if resume:
        sdir = resume
        manifest, sched = resume_state(sdir, executor)
        sweep_id, cfg = manifest["sweep_id"], manifest["config"]
        print(f"resuming {sweep_id}: {manifest['resumed'][-1]['done']} recorded, {len(sched)} owed", flush=True)
    else:
        sweep_id = time.strftime("%Y%m%d-%H%M%S") + (f"-{label}" if label else "")
        sdir = (out_root or home() / "sweeps") / sweep_id
        sdir.mkdir(parents=True)
        manifest = {
            "sweep_id": sweep_id, "label": label, "parallel": parallel, "schedule": sched, "config": cfg,
            "executor": executor.describe(), "host": {"cpus": os.cpu_count(), "platform": platform.platform()},
            "started_at": time.time(),
        }
    (sdir / "manifest.json").write_text(json.dumps(manifest, indent=2, default=str))
    # the parse, before any session and outside every run's wall time (vgbench/warm.py)
    for t, a in sorted({(t, a) for t, a, _ in sched}):
        warm.ensure(load_task(t), cfg["arms"][a], executor)
    # A usage window running out would discard every run left, one after another.
    # So a usage-limit stops new runs for pause_s and runs a replacement for the one
    # it lost; the discard still counts. Runs already in flight finish.
    gate = threading.Event()
    gate.set()
    replaced = 0

    def one(t, a, i):
        gate.wait()
        if manifest.get("aborted"):
            return None
        return run_one(t, a, i, sdir, cfg, executor, keep_trees=keep_trees, sweep_id=sweep_id)

    with ThreadPoolExecutor(max_workers=parallel) as pool:
        pending = {pool.submit(one, t, a, i): (t, a, i) for t, a, i in sched}
        k = 0
        while pending:
            done, _ = wait(pending, return_when=FIRST_COMPLETED)
            for f in done:
                t, a, i = pending.pop(f)
                if f.cancelled() or f.result() is None:
                    continue
                r = f.result()
                k += 1
                c = r.get("claude") or {}
                kind = (r.get("truncation") or {}).get("kind") if (r.get("truncation") or {}).get("truncated") else None
                print(f"[{k}/{len(sched) + replaced}] {r['run_id']}: {r['status']}{f' ({kind})' if kind else ''}"
                      f" cost {c.get('cost_usd')} wall {r.get('wall_s')} s", flush=True)
                # A rejected credential fails every run the same way: stop starting them.
                if kind == "auth-error" and not manifest.get("aborted"):
                    manifest["aborted"] = {"reason": "auth-error", "run": r["run_id"]}
                    left = sum(fut.cancel() for fut in pending)
                    manifest["aborted"]["not_started"] = left
                    gate.set()
                    print(f"the credential was rejected ({r['run_id']}); {left} run(s) not started. "
                          "Re-save the token (bash bench/docker/save-token.sh) and run again.", flush=True)
                # a run the machine slept through is replaced too, with no pause (vgbench/stream.py suspended)
                if kind == "suspend" and replaced < MAX_REPLACED and i < REPLACEMENT:
                    replaced += 1
                    pending[pool.submit(one, t, a, i + REPLACEMENT)] = (t, a, i + REPLACEMENT)
                    print(f"suspended during {r['run_id']}: replaced", flush=True)
                if kind == "usage-limit" and pause_s and replaced < MAX_REPLACED:
                    replaced += 1
                    pending[pool.submit(one, t, a, i + REPLACEMENT)] = (t, a, i + REPLACEMENT)
                    if gate.is_set():
                        gate.clear()
                        threading.Timer(pause_s, gate.set).start()
                        manifest.setdefault("paused", []).append({"at": time.time(), "after": r["run_id"], "seconds": pause_s})
                        print(f"usage limit reached ({r['run_id']}): no new runs for {pause_s} s", flush=True)
    manifest["ended_at"] = time.time()
    (sdir / "manifest.json").write_text(json.dumps(manifest, indent=2, default=str))
    return sdir


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--pilot", action="store_true")
    ap.add_argument("--tasks")
    ap.add_argument("--plan", type=Path, help="a JSON list of {tasks, arms, n}")
    ap.add_argument("--resume", type=Path, help="a sweep folder the machine stopped: run what it still owes, same schedule and image")
    ap.add_argument("--label", default="")
    ap.add_argument("--pause-on-limit", type=int, default=1800, help="seconds to hold new runs after a usage-limit discard (0: off)")
    ap.add_argument("--arms")
    ap.add_argument("--n", type=int)
    # 2 at a time by default: on a subscription the binding limit is the plan's
    # usage window, shared with whatever else the account is doing
    ap.add_argument("--parallel", type=int, default=2)
    ap.add_argument("--executor", choices=["docker", "local"], default="docker")
    ap.add_argument("--image", default="vgbench:latest")
    ap.add_argument("--credential", choices=["subscription", "api-key"], default="subscription")
    ap.add_argument("--claude-bin")
    ap.add_argument("--python", default=sys.executable)
    ap.add_argument("--keep-trees", action="store_true")
    # the dev model is arms.yaml's; a named model (the release gate's, or a reviewer's question about another) runs
    # the same schedule on it, recorded in the manifest's config and in every run record
    ap.add_argument("--model", help="the model the agent runs on (default: arms.yaml's model)")
    a = ap.parse_args()
    cfg = load_arms()
    if a.model:
        cfg["model"] = a.model
    arms = a.arms.split(",") if a.arms else list(cfg["arms"])
    unknown = [x for x in arms if x not in cfg["arms"]]
    if unknown:
        raise SystemExit(f"unknown arm(s): {unknown}; arms.yaml has {list(cfg['arms'])}")
    if a.resume:
        sched, label = [], ""
    elif a.plan:
        sched, label = plan_schedule(a.plan), a.label or a.plan.stem
        unknown = sorted({x for _, x, _ in sched} - set(cfg["arms"]))
        if unknown:
            raise SystemExit(f"unknown arm(s) in the plan: {unknown}")
    elif a.pilot:
        sched, label = pilot_schedule(arms), "pilot"
    elif a.tasks:
        sched, label = schedule(a.tasks.split(","), arms, a.n or cfg["n"]), ""
    else:
        raise SystemExit("name --pilot, --plan or --tasks")
    # Windows asked not to sleep for the sweep's length (vgbench/awake.py); a suspend is still detected per run
    with KeepAwake() as awake:
        if awake.held:
            print("keeping Windows awake for the sweep (idle sleep only: a closed lid still suspends, and is detected per run)", flush=True)
        sdir = sweep(sched, cfg, make_executor(a), a.parallel, keep_trees=a.keep_trees, label=label, pause_s=a.pause_on_limit, resume=a.resume)
    print(f"sweep: {sdir}")
    if a.pilot:
        from pilot_report import render
        report = BENCH / "results" / f"pilot-{sdir.name}.md"
        report.parent.mkdir(exist_ok=True)
        report.write_text(render(sdir))
        print(f"report: {report}")


if __name__ == "__main__":
    main()
