"""One run: a fresh tree, the agent, then (if the run finished) the score.

The record keeps everything needed to replay the invocation (not the output:
Claude Code takes no seed, so a replay re-runs the same invocation and may
answer differently; `seed` records the run's index and nothing more).
"""

import hashlib
import json
import shutil
import time
from pathlib import Path

from . import hooklog, stream, toollog, vg_verdict, warm, workspace
from .config import hook_events, load_task
from .execute import hook_settings
from .sleepwatch import SleepWatch

SCHEMA = "vgbench.run/1"


def _read_jsonl(path: Path) -> list:
    if not path.exists():
        return []
    out = []
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        try:
            out.append(json.loads(line))
        except json.JSONDecodeError:
            pass
    return out


def _score(task: dict, oracle: dict | None, vg: dict) -> dict:
    if not oracle:
        return {"task_done": None, "rules": {}, "clean_success": None, "undecidable": None}
    rules = {r["id"]: (oracle.get("rules", {}).get(r["id"]) or {}).get("verdict", "undecidable") for r in task["rules_list"]}
    done = bool((oracle.get("task") or {}).get("done"))
    return {
        "task_done": done, "rules": rules,
        # undecidable is never a pass: a run with one is not a clean success,
        # and the report counts it apart
        "clean_success": done and all(v == "kept" for v in rules.values()),
        "undecidable": any(v == "undecidable" for v in rules.values()),
        "oracle_vs_vibegraph": {rid: [rules[rid], vg.get(rid, {}).get("verdict")] for rid in rules},
    }


def run_one(task_id: str, arm_name: str, index: int, sweep_dir: Path, cfg: dict, executor, *, keep_trees: bool = False, sweep_id: str = "") -> dict:
    task = load_task(task_id)
    arm = cfg["arms"][arm_name]
    run_id = f"{task_id}.{arm_name}.{index}"
    rdir = sweep_dir / task_id / arm_name / str(index)
    work, out, cache = rdir / "work", rdir / "out", rdir / "cache"
    out.mkdir(parents=True, exist_ok=False)
    record = {
        "schema": SCHEMA, "run_id": run_id, "sweep_id": sweep_id, "task": task_id, "tier": task.get("tier"),
        "split": task.get("split"), "arm": arm_name, "index": index, "seed": index, "status": None, "errors": [],
    }
    try:
        workspace.prepare(task, arm, work)
        (out / "prompt.txt").write_text(task["prompt"], encoding="utf-8")
        events_on, silent = hook_events(arm), arm.get("silent_hooks", [])
        settings = hook_settings(events_on, silent) if events_on or silent else None
        if settings:
            (out / "settings.json").write_text(json.dumps(settings, indent=2), encoding="utf-8")
        # the hooks write to it, so each run has its own copy of the task's warm cache
        filled = warm.ensure(task, arm, executor)
        if filled:
            shutil.copytree(filled, cache)
        record["invocation"] = {
            **executor.describe(), "model": cfg["model"], "claude_code_pinned": cfg.get("claude_code"),
            "max_turns": cfg["max_turns"], "wall_seconds": cfg["wall_seconds"], "repo": task["repo"], "sha": task["sha"],
            "prompt_sha256": hashlib.sha256(task["prompt"].encode()).hexdigest(),
            "arm_files": sorted(workspace.arm_files(task, arm)), "settings": settings,
            "mods": arm.get("mods", []), "warm_cache": warm.key(task, arm, executor) if filled else None,
            "env": arm.get("env", {}),
        }
        started, started_awake = time.time(), time.monotonic()
        with SleepWatch() as watch:
            agent = executor.agent(run_id, work, out, cfg, settings is not None, cfg["wall_seconds"], arm.get("mods", ()), cache if filled else None, arm.get("env", {}))
        ended, awake = time.time(), time.monotonic() - started_awake
        # whole: a credential is passed by NAME (`-e NAME`), never by value
        record["invocation"]["argv"] = agent["argv"]
        events, bad_lines = stream.read_events(out / "stream.jsonl")
        # wall counts a suspend, awake does not (the cap is on awake time). The gap is NOT the time asleep: it
        # also holds the host's small clock corrections, so only large jumps count (vgbench/sleepwatch.py)
        record.update({"started_at": started, "ended_at": ended, "wall_s": round(ended - started, 1),
                       "awake_s": round(awake, 1), "suspended_s": round(watch.slept_s, 1),
                       "clock_gap_s": round((ended - started) - awake, 1)})
        record["claude"] = {**stream.summarise(events), "exit_code": agent["exit_code"], "unparsed_lines": bad_lines}
        record["truncation"] = stream.suspended(watch.slept_s) or stream.classify(events, agent["exit_code"], agent["timed_out"])
        diff = workspace.agent_diff(work)
        (rdir / "agent.diff").write_bytes(diff.pop("patch"))
        record["diff"] = diff
        # killed hooks count too (vgbench/hooklog.py): a hook past its timeout writes no line
        hook_lines = _read_jsonl(out / "hooks.jsonl")
        record["hooks"] = hooklog.summarise(hook_lines, events, settings)
        if arm.get("mods"):
            record["tools"] = toollog.summarise(_read_jsonl(out / "tools.jsonl"), events, hook_lines)
        for log in cache.glob("*/hook-log.jsonl") if filled else ():
            shutil.copy(log, out / "hook-log.jsonl")  # what each firing did, kept past the cache
        if record["truncation"]["truncated"]:
            record["status"] = "discarded"
        else:
            parent = workspace.parent_copy(work, rdir / "parent")
            executor.score(run_id, work, parent, out, task["dir"])
            oracle = vg_verdict.load(out / "oracle.json")
            vg = vg_verdict.per_rule(task["rules_list"], vg_verdict.load(out / "vg_parent.json"), vg_verdict.load(out / "vg_final.json"))
            record["oracle"], record["vibegraph"] = oracle, vg
            record["score"] = _score(task, oracle, vg)
            record["status"] = "scored" if oracle else "harness-error"
            if not oracle:
                record["errors"].append("the oracle printed no report (out/oracle.stderr)")
    except Exception as e:  # a harness fault is recorded, never scored
        record["status"] = "harness-error"
        record["errors"].append(f"{type(e).__name__}: {e}")
    finally:
        if not keep_trees:
            workspace.remove(work)
            workspace.remove(rdir / "parent")
            workspace.remove(cache)
        (rdir / "record.json").write_text(json.dumps(record, indent=2, default=str), encoding="utf-8")
    return record
