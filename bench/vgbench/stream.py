"""Claude Code's stream-json output: what a run cost, and whether it finished.

A run that did not finish is DISCARDED, never scored (Ben, 2026-11-04):
truncation is not random across arms, since a hooked session sends more and
can run longer, so scoring a cut-off run as a failure, or quietly dropping it,
would both bias the comparison. Every discard keeps its kind, and the report
counts discards per arm.
"""

import json
import re
from pathlib import Path

KINDS = ("timeout", "no-result", "max-turns", "usage-limit", "rate-limit", "auth-error", "api-error",
         "context-overflow", "execution-error", "nonzero-exit", "suspend")

# suspend (2026-11-13, found diagnosing h013's one "timeout"): the machine slept
# during a run. The wall cap counts awake time (subprocess's monotonic clock),
# so a 3-hour standby left a run killed only after 1,800 awake seconds, and a
# run that finished inside its cap across a standby was scored as if nothing
# happened, its API calls cut off for the duration. 10 scored runs in 5 sweeps
# had (bench/hypotheses/h013-anchored-delivery.md). A run that spent this long
# suspended is discarded and run again.
SUSPEND_LIMIT_S = 30


def suspended(wall_s: float, awake_s: float, limit: float = SUSPEND_LIMIT_S) -> dict | None:
    """A truncation for a run the machine slept through, or None."""
    gone = wall_s - awake_s
    if gone < limit:
        return None
    return {"truncated": True, "kind": "suspend", "detail": f"the machine was suspended for about {gone:.0f} s of this run (wall {wall_s:.0f} s, awake {awake_s:.0f} s)"}

# auth-error (2026-11-04, the first pilot: all 20 runs answered "401 Invalid
# bearer token"): the credential was rejected. Not transient, so a sweep stops
# on it (sweep.py) instead of failing every run the same way.
AUTH = re.compile(r"failed to authenticate|invalid bearer token|api error: 401\b|invalid x-api-key|authentication_error", re.I)

PATTERNS = [
    ("usage-limit", re.compile(r"usage limit|limit reached|hit your [0-9a-z-]* limit|out of (extra )?usage|session limit|upgrade your plan", re.I)),
    ("rate-limit", re.compile(r"rate.?limit|\b429\b|too many requests", re.I)),
    ("auth-error", AUTH),
    ("context-overflow", re.compile(r"prompt is too long|context (length|window)|maximum context", re.I)),
    ("api-error", re.compile(r"overloaded|\b5\d\d\b|api error|internal server error|connection (error|reset)|ECONNRESET|socket hang up", re.I)),
]
# A run that reports success is discarded only on Claude Code's own limit
# message, and only when that is all it said: an agent's closing summary may
# well mention a limit.
CLI_LIMIT = re.compile(r"Claude AI usage limit reached|you've hit your (session |weekly |usage )?limit|limit reached\|\d{9,}", re.I)


def read_events(path: Path):
    """(events, lines that were not JSON)."""
    events, bad = [], 0
    if not path.exists():
        return events, bad
    for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
        if not line.strip():
            continue
        try:
            events.append(json.loads(line))
        except json.JSONDecodeError:
            bad += 1
    return events, bad


def _texts(e) -> list:
    if e.get("type") == "assistant":
        return [b.get("text", "") for b in (e.get("message") or {}).get("content", []) if isinstance(b, dict) and b.get("type") == "text"]
    if e.get("type") == "result":
        return [str(e.get("result") or ""), *map(str, e.get("errors") or [])]
    return []


def summarise(events) -> dict:
    result = next((e for e in reversed(events) if e.get("type") == "result"), None)
    init = next((e for e in events if e.get("type") == "system" and e.get("subtype") == "init"), None)
    tools = sum(1 for e in events if e.get("type") == "assistant"
                for b in (e.get("message") or {}).get("content", []) if isinstance(b, dict) and b.get("type") == "tool_use")
    out = {
        "session_id": (init or {}).get("session_id"), "model": (init or {}).get("model"),
        "claude_code": (init or {}).get("claude_code_version"), "tool_calls": tools,
        "result_subtype": None, "is_error": None, "cost_usd": None, "num_turns": None,
        "duration_ms": None, "duration_api_ms": None, "usage": None,
    }
    if result:
        out.update({
            "result_subtype": result.get("subtype"), "is_error": result.get("is_error"),
            "cost_usd": result.get("total_cost_usd"), "num_turns": result.get("num_turns"),
            "duration_ms": result.get("duration_ms"), "duration_api_ms": result.get("duration_api_ms"),
            "usage": result.get("usage"),
        })
    return out


def _match(texts) -> str | None:
    for kind, rx in PATTERNS:
        if any(rx.search(t) for t in texts):
            return kind
    return None


def classify(events, exit_code: int | None, timed_out: bool) -> dict:
    """{"truncated", "kind", "detail"}: whether the run finished, and if not, why."""
    result = next((e for e in reversed(events) if e.get("type") == "result"), None)
    last_texts = [t for e in events[-5:] for t in _texts(e)]
    if timed_out:
        return {"truncated": True, "kind": "timeout", "detail": "the run passed its wall-clock cap and was stopped"}
    if result is None:
        kind = _match(last_texts) or "no-result"
        return {"truncated": True, "kind": kind, "detail": f"no result event (exit {exit_code})"}
    texts = _texts(result)
    subtype = str(result.get("subtype") or "")
    if subtype == "error_max_turns":
        return {"truncated": True, "kind": "max-turns", "detail": f"stopped at {result.get('num_turns')} turns"}
    # The CLI's own field first (2026-11-05): "You've hit your 5-hour limit" matched no
    # pattern, so 12 screen runs read execution-error and the sweep never paused.
    api_error = str(result.get("api_error") or "")
    if api_error:
        kind = "usage-limit" if "usage_limit" in api_error else "rate-limit" if result.get("api_error_status") == 429 \
            else "auth-error" if result.get("api_error_status") in (401, 403) else "api-error"
        return {"truncated": True, "kind": kind, "detail": f"{api_error}: {(texts[0] if texts else '')[:250]}"}
    if result.get("is_error") or subtype.startswith("error"):
        return {"truncated": True, "kind": _match(texts + last_texts) or "execution-error", "detail": (texts[0] if texts else subtype)[:300]}
    if texts and len(texts[0]) < 400 and CLI_LIMIT.search(texts[0]):
        return {"truncated": True, "kind": "usage-limit", "detail": texts[0][:300]}
    if exit_code not in (0, None):
        return {"truncated": True, "kind": "nonzero-exit", "detail": f"a result was written and the CLI exited {exit_code}"}
    return {"truncated": False, "kind": None, "detail": ""}
