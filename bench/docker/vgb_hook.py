#!/usr/bin/env python3
"""vgb-hook <event>: one VibeGraph hook, recorded (bench/PROPOSAL.md section 5).

Runs `vibegraph hook <event>` with the payload Claude Code sent and passes its
output and exit code back unchanged. Appends one line to /out/hooks.jsonl: the
event, the payload and reply sizes, the exit code and how long it took. On a
block (exit 2) it keeps the tree as it was, so the oracle can later say
whether the block was right.
"""

import io
import json
import subprocess
import sys
import tarfile
import time
from pathlib import Path

OUT, WORK = Path("/out"), Path("/work")


def snapshot(n: int):
    blocks = OUT / "blocks"
    blocks.mkdir(exist_ok=True)
    diff = subprocess.run(["git", "-C", str(WORK), "diff", "HEAD", "--binary"], capture_output=True).stdout
    (blocks / f"{n}.diff").write_bytes(diff)
    names = subprocess.run(["git", "-C", str(WORK), "ls-files", "--others", "--exclude-standard", "-z"], capture_output=True).stdout
    with tarfile.open(blocks / f"{n}.untracked.tgz", "w:gz") as tar:
        for name in filter(None, names.decode("utf-8", "replace").split("\0")):
            p = WORK / name
            if p.is_file() and p.stat().st_size <= 2_000_000:
                tar.add(p, arcname=name)


def log(rec):
    with open(OUT / "hooks.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")


def injected_chars(stdout: bytes, stderr: bytes, code: int) -> int:
    """What this firing put in front of the model: the context, or a block's text."""
    if code == 2:
        return len(stderr.decode("utf-8", "replace"))
    try:
        return len(json.loads(stdout).get("hookSpecificOutput", {}).get("additionalContext") or "")
    except (ValueError, AttributeError):
        return 0


def tree_moved() -> bool:
    """Did the working tree change since the last post-edit? A Bash call may be an edit or an `ls`."""
    status = subprocess.run(["git", "-C", str(WORK), "status", "--porcelain"], capture_output=True).stdout
    mark = OUT / ".tree-status"
    moved = not mark.exists() and bool(status) or mark.exists() and mark.read_bytes() != status
    mark.write_bytes(status)
    return moved


def main():
    event = sys.argv[1]
    # --silent: the hook runs for the state it sets and its output is dropped
    # (a pull arm's session-start, which still has to take the baseline)
    silent = "--silent" in sys.argv[2:]
    payload = sys.stdin.buffer.read()
    # first, so a hook Claude Code kills at its timeout still leaves a trace
    # (a start with no end: vgbench/hooklog.py counts it as killed)
    log({"event": event, "phase": "start", "at": time.time()})
    t0 = time.monotonic()
    p = subprocess.run(["vibegraph", "hook", event, "--root", str(WORK), "--vg-hook"], input=payload, capture_output=True)
    rec = {"event": event, "phase": "end", "in_bytes": len(payload), "out_bytes": len(p.stdout), "err_bytes": len(p.stderr),
           "exit": p.returncode, "ms": round((time.monotonic() - t0) * 1000), "at": time.time(),
           "injected_chars": 0 if silent else injected_chars(p.stdout, p.stderr, p.returncode)}
    if silent:
        rec["silent"] = True
    # The text itself, per firing (2026-11-10): sizes alone read a rule the cap
    # had cut as delivered, and it took a replay to see what the model was sent.
    if p.stdout or p.stderr:
        (OUT / "payloads").mkdir(exist_ok=True)
        n = len(list((OUT / "payloads").glob("*.out")))
        (OUT / "payloads" / f"{n:03d}-{event}.out").write_bytes(p.stderr if p.returncode == 2 else p.stdout)
        rec["payload"] = f"payloads/{n:03d}-{event}.out"
    if event == "post-edit":
        try:
            rec["tool"] = json.loads(payload).get("tool_name")
        except ValueError:
            rec["tool"] = None
        rec["tree_moved"] = tree_moved()
    if p.returncode == 2:
        n = len(list((OUT / "blocks").glob("*.diff"))) if (OUT / "blocks").exists() else 0
        snapshot(n)
        rec["block"] = n
    log(rec)
    if silent:
        sys.exit(0)
    sys.stdout.buffer.write(p.stdout)
    sys.stderr.buffer.write(p.stderr)
    sys.exit(p.returncode)


if __name__ == "__main__":
    main()
