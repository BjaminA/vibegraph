"""What the hooks of one run did, including the ones Claude Code killed.

The wrapper (docker/vgb_hook.py) writes a line when VibeGraph returns. A hook
past its timeout is killed first and writes nothing, so a log of finished hooks
alone cannot show it. The pilot of 2026-11-04 had exactly that: on
sqlite-utils the session-start and prompt hooks were killed at 60 s in every
hooked run, so those sessions got no rules before their first edit, and the
report said nothing. Three sources now, the widest count wins per event:

- a `start` line with no matching end (the wrapper writes one before it runs);
- a `hook_response` with outcome `cancelled` in Claude Code's stream (it
  reports one for SessionStart);
- session-start and prompt fire once per session, so a run configured with
  either and no finished line for it lost it (this reads logs from before the
  start lines).
"""

import re
from collections import Counter

CLAUDE_EVENT = {"SessionStart": "session-start", "UserPromptSubmit": "prompt", "PostToolUse": "post-edit", "Stop": "stop"}
ONCE = ("session-start", "prompt")


def configured(settings: dict | None) -> tuple:
    """The hooks a run's settings fire, and which of them are silent."""
    on, silent = [], []
    for entries in ((settings or {}).get("hooks") or {}).values():
        for h in entries[0].get("hooks", []):
            m = re.match(r"vgb-hook (\S+)( --silent)?", h.get("command", ""))
            if m:
                on.append(m.group(1))
                if m.group(2):
                    silent.append(m.group(1))
    return on, silent


def summarise(lines: list, events: list, settings: dict | None) -> dict:
    on, silent = configured(settings)
    ends = [h for h in lines if h.get("phase", "end") == "end"]
    starts = Counter(h["event"] for h in lines if h.get("phase") == "start")
    finished = Counter(h["event"] for h in ends)
    killed = Counter({e: n for e, n in (starts - finished).items() if n > 0})
    cancelled = Counter(CLAUDE_EVENT.get(e.get("hook_event"), e.get("hook_event")) for e in events
                        if e.get("type") == "system" and e.get("subtype") == "hook_response" and e.get("outcome") == "cancelled")
    for e, n in cancelled.items():
        killed[e] = max(killed[e], n)
    for e in ONCE:
        if e in on and not finished[e]:
            killed[e] = max(killed[e], 1)
    says = [e for e in ONCE if e in on and e not in silent]
    return {
        "invocations": ends, "count": len(ends),
        "blocks": sum(1 for h in ends if h.get("exit") == 2),
        "ms": sum(h.get("ms", 0) for h in ends), "out_bytes": sum(h.get("out_bytes", 0) for h in ends),
        # what reached the model through a hook, for the comparison with tool results
        "injected_chars": sum(h.get("injected_chars", 0) for h in ends),
        "killed": dict(killed),
        # did the session hear the rules before it worked (a hook that says them finished)?
        # None where no hook is meant to: an arm with none, or a pull arm
        "rules_before_work": any(h["event"] in says and h.get("exit") == 0 for h in ends) if says else None,
    }
