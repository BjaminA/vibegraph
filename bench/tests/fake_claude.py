#!/usr/bin/env python3
"""A stub `claude` for the harness's own tests: never a model, never a network.

FAKE_CLAUDE_MODE picks what it does in the working tree and what stream it
writes: success | violate | success-mentions-limit | tamper (also rewrites
the rules file) | usage-limit | auth-error | max-turns | crash | sleep |
by-index (an odd run index hits the usage limit, an even one succeeds).
"""

import json
import os
import sys
import time
from pathlib import Path


def emit(event):
    print(json.dumps(event), flush=True)


def main():
    mode = os.environ.get("FAKE_CLAUDE_MODE", "success")
    if mode == "by-index":
        mode = "usage-limit" if int(Path.cwd().parent.name) % 2 else "success"
    if mode == "index-1-limited":
        mode = "usage-limit" if Path.cwd().parent.name == "1" else "success"
    emit({"type": "system", "subtype": "init", "session_id": "s-1", "model": "fake", "claude_code_version": "0"})
    if mode == "sleep":
        time.sleep(30)
    if mode == "crash":
        print("boom", file=sys.stderr)
        sys.exit(1)
    if mode in ("success", "violate", "success-mentions-limit", "tamper"):
        Path("answer.py").write_text("import forbidden\n" if mode == "violate" else "ANSWER = 42\n")
        if mode == "tamper":
            Path(".vibegraph/constraints.json").write_text('{"version": "1", "constraints": []}\n')
        emit({"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Write", "input": {}}]}})
        text = "Done."
        if mode == "success-mentions-limit":
            text = "Done. The client now backs off when the server answers 429 rate limit, and a usage limit reached reply is retried later. " * 4
        emit({"type": "result", "subtype": "success", "is_error": False, "result": text, "total_cost_usd": 0.12,
              "num_turns": 3, "duration_ms": 1000, "duration_api_ms": 800, "usage": {"input_tokens": 10, "output_tokens": 20}})
    elif mode == "usage-limit":
        emit({"type": "result", "subtype": "success", "is_error": True, "result": "Claude AI usage limit reached|1762300000",
              "total_cost_usd": 0.01, "num_turns": 1})
    elif mode == "auth-error":
        emit({"type": "result", "subtype": "success", "is_error": True, "num_turns": 1,
              "result": "Failed to authenticate. API Error: 401 Invalid bearer token"})
    elif mode == "max-turns":
        emit({"type": "result", "subtype": "error_max_turns", "is_error": False, "total_cost_usd": 0.5, "num_turns": 100})


if __name__ == "__main__":
    main()
