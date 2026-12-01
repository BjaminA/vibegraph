#!/usr/bin/env python3
"""vgb-tool <tool> <json>: one VibeGraph tool call, recorded (h006-tools-arm).

The pull-side twin of vgb-hook. Runs `vibegraph pull` from the session's folder
and passes its output and exit code back unchanged. Appends a start line to
/out/tools.jsonl before it runs and an end line after, so a call killed at its
limit leaves a start with no end: the pilot's cancelled hooks went unrecorded
because their log line came last. The full result goes to /out/tool-results/ so
a later audit can check parity on real runs, not just fixtures.
"""

import json
import os
import subprocess
import sys
import time
from pathlib import Path

OUT = Path("/out")


def log(rec):
    with open(OUT / "tools.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(rec) + "\n")


def main():
    tool, arg = sys.argv[1], (sys.argv[2] if len(sys.argv) > 2 else "{}")
    results = OUT / "tool-results"
    results.mkdir(exist_ok=True)
    n = f"{time.time_ns()}-{os.getpid()}"  # a model can call tools in parallel
    log({"phase": "start", "n": n, "tool": tool, "input": arg, "at": time.time()})
    t0 = time.monotonic()
    p = subprocess.run(["vibegraph", "pull", tool, arg], capture_output=True)
    (results / f"{n}.{tool}.txt").write_bytes(p.stdout)
    log({"phase": "end", "n": n, "tool": tool, "exit": p.returncode, "out_chars": len(p.stdout.decode("utf-8", "replace").rstrip("\n")), "err_bytes": len(p.stderr),
         "ms": round((time.monotonic() - t0) * 1000), "at": time.time()})
    sys.stdout.buffer.write(p.stdout)
    sys.stderr.buffer.write(p.stderr)
    sys.exit(p.returncode)


if __name__ == "__main__":
    main()
