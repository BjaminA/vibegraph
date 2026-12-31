#!/usr/bin/env python3
"""h038: write the five context files of each task from the maintainers' AGENTS.md. Zero tokens; no project code runs.

  python3 bench/h038_arms.py --repo <redis-py clone> [--out <dir>]

Every arm of a task is the same file but for two lines (the rule's slot and the place's slot); true, off-topic text of
about the same length stands in where an arm leaves one out. Prints each arm's size and sha256. Plan: bench/hypotheses/h038-place-arms.md.
"""
import argparse
import hashlib
import re
import subprocess
from pathlib import Path

ARMS = ("norule", "rule", "ruleplace", "placeonly", "wrongplace")
TASKS = {
    "h038-zmove": {
        "agents_at": "68b13424",
        "tree_at": "2113f3b3^",
        # Restatements, places and dangling pointers, removed from EVERY arm.
        "drop": [
            r"^- A new command is not done until .*\n",
            r", `response_callbacks\.py` \(reshapes raw replies into Python types\)",
            r" Before touching any of this, read \[`\.agents/references/command-metadata\.md`\]\([^)]*\)\.",
            r" See \[`\.agents/references/maint-notifications\.md`\]\([^)]*\)\.",
            r"^- `\.agents/` - .*\n",
            r"\n+(?:---\n+)?^#+ [^\n]*\n+Task procedures live in `\.agents/skills/`[\s\S]*\Z",
            r" `specs/sync_async_deduplication_analysis\.md` documents the deliberate duplication\.",
            r"; 2\. Follow `\.agents/sync_async_type_hints_overload_guide\.md`",
            r"; `False` returns the unified shapes, which \*\*must be identical on RESP2 and RESP3\*\*\. See `specs/unified_responses_migration_guide\.md`(?=\.)",
        ],
        "after": r"^- `legacy_responses=True\|False` chooses .*\n",
        "rule": "- `False` returns the unified shapes, which **must be identical on RESP2 and RESP3**.",
        # True, off-topic text of about the same length stands in for whichever line an arm leaves out.
        "norule": "- `False` returns the unified shapes. Most editors wrap the long lines of this file.",
        "noplace": "- This file is plain Markdown, and the order of its sections carries no meaning.",
        "right": ("_RedisCallbacksRESP2", "redis/_parsers/response_callbacks.py", r"^_RedisCallbacksRESP2 = "),
        "wrong": ("_VectorSetBase", "redis/commands/vectorset/__init__.py", r"^class _VectorSetBase"),
        "absent": ["must be identical", "response_callbacks", ".agents/"],
    },
    "h038-port-zero": {
        "agents_at": "22f38fa7^",
        "tree_at": "22f38fa7^",
        "drop": [
            r"^### Sync and async mirrors\n[\s\S]*?(?=^### )",
            r"^`Redis` \(sync\) and `redis\.asyncio\.Redis` are assembled .*\n\n",
            r" Mirror sync/async changes here too\.",
            r"^- Keep sync and async implementations fully aligned .*\n",
            r"^- Follow `\.agents/sync_async_type_hints_overload_guide\.md`\n",
            r"^- Keep type hints identical between sync and async APIs\n",
            r"^## Sync / Async Consistency\n(?:- .*\n)+\n",
            r"^3\. \*\*Sync/Async Check\*\*\n(?: +- .*\n)+\n",
            r"^- \*\*Sync/Async Parity\*\*\n(?: +- .*\n)+\n",
            r"^- Sync/async parity verified\n",
            r"; see `specs/unified_responses_migration_guide\.md`",
        ],
        "after": r"^- Prioritize correctness first, then performance\n",
        "rule": "- Any change in sync must be mirrored in async (and vice versa)\n- Ensure identical signatures, return types, and behavior",
        "norule": "- The lines of this file may be longer than a terminal is wide\n- Most editors wrap them without changing the file",
        "noplace": "- This file is plain Markdown; the order of its sections means nothing.",
        "right": ("RedisCluster.__init__", "redis/asyncio/cluster.py", r"^class RedisCluster\b[\s\S]*?^    def __init__\("),
        "wrong": ("Sentinel.discover_master", "redis/asyncio/sentinel.py", r"^    async def discover_master\("),
        "absent": ["mirrored", "Sync/Async", "parity", ".agents/"],
    },
}


def build(git, t):
    text = git("show", f"{t['agents_at']}:AGENTS.md")
    for pattern in t["drop"]:
        text, n = re.subn(pattern, "", text, flags=re.M)
        assert n, f"no longer in the file: {pattern}"
    for word in t["absent"]:
        assert word not in text, f"still in every arm: {word}"

    def place(which):
        name, path, pattern = t[which]
        src = git("show", f"{t['tree_at']}:{path}")
        m = re.search(pattern, src, re.M)
        assert m, f"{name} is not in {path}"
        return f"- Related code: `{name}` at {path}:{src[: m.end()].count(chr(10)) + 1}."

    right, wrong = place("right"), place("wrong")
    no_rule, no_place = t["norule"], t["noplace"]
    slots = {
        "norule": (no_rule, no_place),
        "rule": (t["rule"], no_place),
        "ruleplace": (t["rule"], right),
        "placeonly": (no_rule, right),
        "wrongplace": (t["rule"], wrong),
    }
    at = re.search(t["after"], text, re.M).end()
    return {a: (f"{r}\n{p}\n", text[:at] + f"{r}\n{p}\n" + text[at:]) for a, (r, p) in slots.items()}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True)
    ap.add_argument("--out")
    a = ap.parse_args()

    def git(*args):
        return subprocess.run(["git", "-C", a.repo, *args], check=True, capture_output=True, text=True).stdout

    for task, t in TASKS.items():
        files = build(git, t)
        print(f"\n{task}")
        for arm in ARMS:
            slot, text = files[arm]
            print(f"  {arm:11} file {len(text)} chars {len(text.split())} words, slot {len(slot)} chars, sha256 {hashlib.sha256(text.encode()).hexdigest()}")
            print("    | " + slot.strip().replace("\n", "\n    | "))
            if a.out:
                d = Path(a.out) / task
                d.mkdir(parents=True, exist_ok=True)
                (d / f"claudemd-{arm}.md").write_text(text, encoding="utf-8")


if __name__ == "__main__":
    main()
