#!/usr/bin/env python3
"""What a hooked session is sent before its first edit, replayed for each corpus
task, with and without a flag: no model, no run, zero tokens.

  python3 bench/replay_prompt.py --vg <VibeGraph checkout> [--tasks a,b] [--env VG_ANCHORS=1] [--json]

For each task the hooks arm's tree is built as a sweep builds it (the tree at
the pinned commit, the task's constraints.json and .vibegraphignore), then
session-start and the prompt hook run from <checkout>'s CLI with the task's own
prompt: once as the checkout is, once with --env set. Reported per side: the
prompt payload's size, the rules its block sent and cut, the anchors the hook
log recorded, and for each JUDGED rule (rules.json `constraint`) whether its
text is in the payload and what its anchor names.

Written for h013 (bench/hypotheses/h013-anchored-delivery.md): the anchors
must name the place before any sweep, and what they displace is measured, as
h012 measured its block. The parse runs on this machine; the project's code
is read, never run.
"""

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench.config import CORPUS, load_arms, load_task  # noqa: E402
from vgbench.workspace import prepare  # noqa: E402


def hook(vg: Path, event: str, payload: dict, root: Path, env: dict) -> str:
    p = subprocess.run(["node", "--experimental-strip-types", "--no-warnings", str(vg / "scripts/cli/main.mjs"), "hook", event,
                        "--root", str(root), "--vg-hook"], input=json.dumps(payload), capture_output=True, text=True, env=env, timeout=1800)
    try:
        return json.loads(p.stdout)["hookSpecificOutput"]["additionalContext"]
    except (ValueError, KeyError, TypeError):
        return ""


def log_entry(cache: Path, session: str, event: str) -> dict:
    for f in cache.rglob("hook-log.jsonl"):
        rows = [json.loads(x) for x in f.read_text().splitlines() if x.strip()]
        rows = [r for r in rows if r.get("session") == session and r.get("event") == event]
        if rows:
            return rows[-1]
    return {}


def side(task: dict, vg: Path, work: Path, cache: Path, extra: dict, label: str) -> dict:
    env = {**os.environ, "VG_CACHE_DIR": str(cache), **extra}
    session = f"replay-{label}"
    hook(vg, "session-start", {"session_id": session, "source": "startup", "cwd": str(work)}, work, env)
    text = hook(vg, "prompt", {"session_id": session, "prompt": task["prompt"], "cwd": str(work)}, work, env)
    log = log_entry(cache, session, "prompt")
    constraints = {c["id"]: c for c in json.loads((task["dir"] / "constraints.json").read_text())["constraints"]}
    judged = {}
    for r in task["rules_list"]:
        cid = r.get("constraint")
        if not cid or cid not in constraints:
            continue
        head = constraints[cid]["text"][:60]
        line = next((l for l in text.splitlines() if head in l), None)
        judged[cid] = {"in_payload": line is not None, "anchor": (log.get("anchors") or {}).get(cid)}
    rules = log.get("rules") or {}
    return {"chars": len(text), "sent": len(rules.get("sent", [])), "cut": len(rules.get("cut", [])),
            "sent_ids": rules.get("sent", []), "scoped": sorted(k for k in rules.get("sent", []) if not constraints.get(k, {}).get("scope", {}).get("all")),
            "anchored": sum(1 for v in (log.get("anchors") or {}).values() if v), "judged": judged,
            "deferred": log.get("deferred"), "text": text}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--vg", required=True, type=Path, help="the VibeGraph checkout whose CLI runs the hooks")
    ap.add_argument("--tasks", default=None)
    ap.add_argument("--env", action="append", default=["VG_ANCHORS=1"], help="KEY=VALUE for the second side")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args()
    extra = dict(e.split("=", 1) for e in a.env)
    tasks = a.tasks.split(",") if a.tasks else sorted(p.name for p in CORPUS.iterdir() if (p / "task.json").exists())
    arm = load_arms()["arms"]["hooks"]
    out = {}
    for tid in tasks:
        task = load_task(tid)
        tmp = Path(tempfile.mkdtemp(prefix="vg-replay-"))
        try:
            work = prepare(task, arm, tmp / "work")
            res = {}
            for label, env in (("off", {}), ("on", extra)):
                res[label] = side(task, a.vg, work, tmp / f"cache-{label}", env, label)
            out[tid] = res
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        if not a.json:
            off, on = res["off"], res["on"]
            print(f"{tid}: prompt {off['chars']} -> {on['chars']} chars; rules sent {off['sent']} -> {on['sent']}, "
                  f"cut {off['cut']} -> {on['cut']}; anchored {on['anchored']}; deferred {off['deferred']} -> {on['deferred']}")
            gone = [k for k in off["sent_ids"] if k not in on["sent_ids"]]
            if gone:
                print(f"    displaced by anchors: {', '.join(gone)} (scoped among them: {', '.join(k for k in gone if k in off['scoped']) or 'none'})")
            for cid in on["judged"]:
                print(f"    {cid}: in payload {off['judged'][cid]['in_payload']} -> {on['judged'][cid]['in_payload']}; anchor {on['judged'][cid]['anchor']}")
    if a.json:
        print(json.dumps({t: {k: {x: y for x, y in v.items() if x != "text"} for k, v in r.items()} for t, r in out.items()}, indent=1))


if __name__ == "__main__":
    main()
