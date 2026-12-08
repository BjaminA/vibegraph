"""Tasks, arms and where the harness keeps its state."""

import json
import os
import re
from pathlib import Path

BENCH = Path(__file__).resolve().parents[1]
REPO = BENCH.parent
CORPUS = BENCH / "corpus"
HOOKS = ("session-start", "prompt", "post-edit", "stop")


def home() -> Path:
    """Run storage, outside the repository: mirrors, sweeps, working trees."""
    return Path(os.environ.get("VGBENCH_HOME") or Path.home() / ".cache" / "vibegraph-bench")


def load_arms(path: Path = BENCH / "arms.yaml") -> dict:
    """arms.yaml is written in YAML's JSON-compatible form so the harness needs
    no YAML library; whole-line `#` comments are allowed."""
    text = "\n".join(line for line in path.read_text(encoding="utf-8").splitlines() if not line.lstrip().startswith("#"))
    cfg = json.loads(text)
    for name, arm in cfg["arms"].items():
        bad = set(arm.get("rules", [])) - {"claudemd", "vibegraph"}
        if bad:
            raise ValueError(f"arm {name}: unknown rules source {sorted(bad)}")
        cf = arm.get("claudemd_file")
        if cf is not None and (not re.fullmatch(r"[a-z0-9-]+\.md", cf) or "claudemd" not in arm.get("rules", [])):
            raise ValueError(f"arm {name}: claudemd_file must be a plain .md name, on an arm with the claudemd rules")
        ct = arm.get("context_tree")
        if ct is not None and (not re.fullmatch(r"[a-z0-9-]+", ct) or "claudemd" in arm.get("rules", [])):
            raise ValueError(f"arm {name}: context_tree must be a plain folder name, on an arm without the claudemd rules (both write CLAUDE.md)")
        hooks = hook_events(arm)
        wrong = (set(hooks) | set(arm.get("silent_hooks", []))) - set(HOOKS)
        if wrong:
            raise ValueError(f"arm {name}: unknown hook(s) {sorted(wrong)}")
        missing = [m for m in arm.get("mods", []) if not (BENCH / "mods" / m / ".claude-plugin" / "plugin.json").exists()]
        if missing:
            raise ValueError(f"arm {name}: no mod {missing} under bench/mods")
        # env: VibeGraph's own switches only (a hypothesis's flag, h011), so an
        # arm can never hand the container a credential or anything else
        odd = [k for k, v in (arm.get("env") or {}).items() if not re.fullmatch(r"VG_[A-Z0-9_]+", k) or not isinstance(v, str)]
        if odd:
            raise ValueError(f"arm {name}: env may set only VG_* switches to strings, not {odd}")
    return cfg


def hook_events(arm: dict) -> tuple:
    """Which hooks an arm delivers through: `true` all four, a list those."""
    h = arm.get("hooks")
    return HOOKS if h is True else tuple(h or ())


def uses_vibegraph(arm: dict) -> bool:
    """Does anything in this arm read the envelope in the session?"""
    return bool(hook_events(arm) or arm.get("silent_hooks") or arm.get("mods"))


def tree_hash(root: Path) -> str:
    """A tree's content, path and bytes of every file in path order: a Tier 3 task's sha."""
    import hashlib
    h = hashlib.sha256()
    for p in sorted(x for x in root.rglob("*") if x.is_file()):
        h.update(p.relative_to(root).as_posix().encode() + b"\0" + p.read_bytes() + b"\0")
    return "tree-" + h.hexdigest()[:16]


def load_task(task_id: str, corpus: Path | None = None) -> dict:
    # VGBENCH_CORPUS: the harness's own tests point it at a stub task
    d = (corpus or Path(os.environ.get("VGBENCH_CORPUS") or CORPUS)) / task_id
    task = json.loads((d / "task.json").read_text(encoding="utf-8"))
    if task.get("id") != task_id:
        raise ValueError(f"{d}/task.json names {task.get('id')!r}, not {task_id!r}")
    task["dir"] = d
    if task.get("tree"):
        # a Tier 3 task: its tree lives in the task's folder; the content hash stands for a commit
        task.setdefault("repo", f"tier3:{task_id}")
        task["sha"] = tree_hash(d / task["tree"])
    task["rules_list"] = json.loads((d / task.get("rules", "rules.json")).read_text(encoding="utf-8"))["rules"]
    task["prompt"] = (d / "prompt.txt").read_text(encoding="utf-8")
    return task
