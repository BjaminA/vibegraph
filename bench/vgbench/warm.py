"""The warm cache: VibeGraph's parse, done before Claude starts (Ben, 2026-11-05).

In the pilot a cold parse outlasted the 60 s hooks on sqlite-utils, so those
sessions got no rules. A warm cache keeps the bench measuring delivery rather
than the parse. Built once per (image, task, arm's files), through the real
session-start hook in the same container limits, and copied into each run: the
hooks write to it, so runs never share one. Arms that read no envelope get none
and lose nothing. Stated with every result: the bench does not measure a cold
first session (TODO.md, scaling limit 2, is that product defect).

The cache is keyed on the tree's content and its root, and every run's root is
/work, so a tree rebuilt for a run hits it. The arm's files are in the key
because they are in the tree: CLAUDE.md changes the set of paths.
"""

import hashlib
import shutil
import threading
from pathlib import Path

from . import workspace
from .config import home, uses_vibegraph

_locks: dict = {}
_guard = threading.Lock()


def key(task: dict, arm: dict, executor) -> str:
    h = hashlib.sha256()
    h.update(str(executor.describe().get("image_id", "local")).encode())
    h.update(task["sha"].encode())
    for rel, text in sorted(workspace.arm_files(task, arm).items()):
        h.update(rel.encode() + b"\0" + text.encode() + b"\0")
    return h.hexdigest()[:16]


def ensure(task: dict, arm: dict, executor) -> Path | None:
    """The filled cache for this task and arm, built if it is not there yet."""
    if not uses_vibegraph(arm):
        return None
    k = key(task, arm, executor)
    d = home() / "warm" / k
    with _guard:
        lock = _locks.setdefault(k, threading.Lock())
    with lock:
        if (d / "done").exists():
            return d / "cache"
        shutil.rmtree(d, ignore_errors=True)
        (d / "cache").mkdir(parents=True)
        tree = d / "tree"
        try:
            workspace.prepare(task, arm, tree)
            r = executor.warm(f"{task['id']}-{k}", tree, d / "cache")
        finally:
            workspace.remove(tree)
        if r["exit_code"] != 0:
            raise RuntimeError(f"warming {task['id']} failed (exit {r['exit_code']}): {r['stderr']}")
        (d / "done").write_text(f"{r['seconds']}\n")
    return d / "cache"
