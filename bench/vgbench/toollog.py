"""What the VibeGraph tools did in one run (h006-tools-arm, Phase 1).

The pull-side record. A tool that silently returns nothing under load is the
pull version of a cancelled hook, and the pilot showed those go unrecorded, so
every call is accounted for from two sides: the wrapper's start and end lines
(docker/vgb_tool.py) and Claude Code's stream.

- outcome: `completed`, `errored` (the tool answered with a failure), `killed`
  (a start with no end: the mod's timeout, or the session ended under it);
- when: `before-first-edit`, `after-block` (the last hook before it blocked),
  `at-end` (no edit came after it), or `between-edits`;
- delivered_chars against out_chars: what the model got against what the tool
  produced, so a cut by Claude Code's own limit on a tool result shows;
- tokens: an ESTIMATE (characters / 4), on both sides of the comparison, because
  nothing offline counts real ones. Like for like, not exact.
"""

from collections import Counter

PREFIX = "mcp__vibegraph-tools__"
EDIT_TOOLS = {"Write", "Edit", "MultiEdit", "NotebookEdit"}
CHARS_PER_TOKEN = 4


def _blocks(e) -> list:
    return [b for b in (e.get("message") or {}).get("content", []) if isinstance(b, dict)] if isinstance((e.get("message") or {}).get("content"), list) else []


def stream_calls(events: list) -> list:
    """Each VibeGraph tool_use in the stream, with what came back to the model."""
    calls, by_id = [], {}
    for e in events:
        for b in _blocks(e):
            if b.get("type") == "tool_use" and str(b.get("name", "")).startswith(PREFIX):
                c = {"tool": b["name"][len(PREFIX):], "input": b.get("input"), "delivered_chars": None, "is_error": None}
                calls.append(c)
                by_id[b.get("id")] = c
            elif b.get("type") == "tool_result" and b.get("tool_use_id") in by_id:
                body = b.get("content")
                text = body if isinstance(body, str) else "".join(x.get("text", "") for x in body or [] if isinstance(x, dict))
                by_id[b["tool_use_id"]].update(delivered_chars=len(text), is_error=bool(b.get("is_error")))
    return calls


def _when(at: float, hooks: list) -> str:
    edits = [h["at"] for h in hooks if h.get("event") == "post-edit" and (h.get("tool") in EDIT_TOOLS or h.get("tree_moved"))]
    if not any(t < at for t in edits):
        return "before-first-edit"
    before = [h for h in hooks if h["at"] < at]
    if before and before[-1].get("exit") == 2:
        return "after-block"
    return "at-end" if not any(t > at for t in edits) else "between-edits"


def summarise(tool_lines: list, events: list, hook_lines: list) -> dict:
    hooks = sorted((h for h in hook_lines if h.get("phase", "end") == "end" and "at" in h), key=lambda h: h["at"])
    ends = {h["n"]: h for h in tool_lines if h.get("phase") == "end"}
    seen = stream_calls(events)
    calls = []
    for s in (h for h in tool_lines if h.get("phase") == "start"):
        end = ends.get(s["n"])
        calls.append({
            "n": s["n"], "tool": s["tool"], "input": s.get("input"), "when": _when(s["at"], hooks),
            "outcome": "killed" if end is None else "completed" if end.get("exit") == 0 else "errored",
            "ms": (end or {}).get("ms"), "out_chars": (end or {}).get("out_chars"),
        })
    # the stream's order is the calls' order; a call the wrapper never saw failed in the mod
    for c, s in zip(calls, [x for x in seen]):
        c["delivered_chars"] = s["delivered_chars"]
        c["stream_error"] = s["is_error"]
    chars = sum(s["delivered_chars"] or 0 for s in seen)
    return {
        "called": bool(seen), "count": len(seen), "by_tool": dict(Counter(s["tool"] for s in seen)),
        "by_when": dict(Counter(c["when"] for c in calls)), "by_outcome": dict(Counter(c["outcome"] for c in calls)),
        "unanswered": sum(1 for s in seen if s["delivered_chars"] is None),
        "never_reached_wrapper": max(0, len(seen) - len(calls)),
        "tool_search": sum(1 for e in events for b in _blocks(e) if b.get("type") == "tool_use" and b.get("name") == "ToolSearch" and "vibegraph" in str(b.get("input", "")).lower()),
        "result_chars": chars, "result_tokens_est": chars // CHARS_PER_TOKEN,
        "calls": calls,
    }
