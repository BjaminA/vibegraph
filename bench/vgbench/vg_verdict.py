"""VibeGraph's verdict per rule, for the oracle-against-VibeGraph table.

The one module that reads VibeGraph's output. It never decides a score: the
oracle does. It reads `vibegraph check --json`, run in the scoring container
on the parent tree and on the final tree with the task's constraints.json, and
calls a rule violated only by an offender the run INTRODUCED, as the post-edit
hook does: a real repository may already break a rule somewhere.
"""

import json
from pathlib import Path

PASS, VIOLATED, UNVERIFIABLE = "pass", "violated", "unverifiable"
NOT_EXPRESSIBLE, NOT_CHECKED, NO_OUTPUT = "not-expressible", "not-checked", "no-output"


def load(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


def _rows(report, cid):
    return [r for r in (report or {}).get("results", []) if r.get("id") == cid]


def per_rule(rules, parent, final) -> dict:
    """{rule id: {"verdict", "new_offenders", "reason"}}."""
    out = {}
    for rule in rules:
        cid = rule.get("constraint")
        if not cid:
            out[rule["id"]] = {"verdict": NOT_EXPRESSIBLE, "new_offenders": [], "reason": "no checkable translation"}
            continue
        if final is None:
            out[rule["id"]] = {"verdict": NO_OUTPUT, "new_offenders": [], "reason": "check printed no report"}
            continue
        rows = _rows(final, cid)
        if not rows:
            out[rule["id"]] = {"verdict": NOT_CHECKED, "new_offenders": [], "reason": f"no result row for {cid}"}
            continue
        before = {(r.get("rule"), o) for r in _rows(parent, cid) for o in r.get("offenders") or []}
        was_unverifiable = {r.get("rule") for r in _rows(parent, cid) if r.get("verdict") == UNVERIFIABLE}
        new = sorted({o for r in rows if r.get("verdict") == VIOLATED for o in r.get("offenders") or [] if (r.get("rule"), o) not in before})
        if new:
            verdict, reason = VIOLATED, "new offenders"
        elif any(r.get("verdict") == UNVERIFIABLE for r in rows):
            # never a pass, whoever made it so: the check did not say the rule held
            verdict = UNVERIFIABLE
            inherited = all(r.get("rule") in was_unverifiable for r in rows if r.get("verdict") == UNVERIFIABLE)
            reason = ("already so on the parent: " if inherited else "") + "; ".join(str(r.get("reason", ""))[:200] for r in rows if r.get("verdict") == UNVERIFIABLE)
        else:
            verdict, reason = PASS, ""
        out[rule["id"]] = {"verdict": verdict, "new_offenders": new, "reason": reason}
    return out
