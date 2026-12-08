"""A run's working tree: the task's repository at its pinned commit, as ONE
fresh commit with the arm's files in it.

Fresh, because a cloned history would hand a real-history task its own future
fix; one commit, so the agent's change is `git diff HEAD`. The commit's author
and date are fixed, so every arm's tree differs only by the arm's files.
"""

import os
import shutil
import subprocess
import threading
from pathlib import Path

from .config import home

GIT_ENV = {
    "GIT_AUTHOR_NAME": "workspace", "GIT_AUTHOR_EMAIL": "workspace@localhost",
    "GIT_COMMITTER_NAME": "workspace", "GIT_COMMITTER_EMAIL": "workspace@localhost",
    "GIT_AUTHOR_DATE": "2026-01-01T00:00:00Z", "GIT_COMMITTER_DATE": "2026-01-01T00:00:00Z",
}


def git(*args, cwd=None, input=None) -> bytes:
    return subprocess.run(["git", *args], cwd=cwd, input=input, check=True, capture_output=True,
                          env={**os.environ, **GIT_ENV}).stdout


_MIRROR_LOCK = threading.Lock()


def mirror(repo_url: str) -> Path:
    """A local mirror of the task's repository, fetched once. Locked: a sweep's
    parallel runs would otherwise race to create the same mirror."""
    name = repo_url.rstrip("/").split("/")[-1].removesuffix(".git") + ".git"
    m = home() / "mirrors" / name
    with _MIRROR_LOCK:
        if not m.exists():
            m.parent.mkdir(parents=True, exist_ok=True)
            tmp = m.with_name(m.name + ".partial")
            shutil.rmtree(tmp, ignore_errors=True)
            git("clone", "-q", "--mirror", repo_url, str(tmp))
            tmp.rename(m)
    return m


def strip_paths(dest: Path, paths) -> None:
    """task.json `strip`: what no arm may start with, such as the repository's own
    agent files (Claude Code reads AGENTS.md by itself, so a plain arm would have
    the rules). An arm that is meant to have them gets them back as its own file.
    A symbolic link first: CLAUDE.md is often one to AGENTS.md, and once that is
    gone exists() says no while the link stays for the arm to write through."""
    for rel in paths:
        p = dest / rel
        if p.is_symlink() or p.is_file():
            p.unlink()
        elif p.is_dir():
            shutil.rmtree(p)


# What Claude Code, or a plugin it ships with (cc-plugin-agents-md), loads by
# itself from a tree: a task that kept one would hand every arm, plain
# included, whatever it says. Exact names: docs/agents.md in an SDK about agents
# is documentation, not instructions.
INSTRUCTION_NAMES = {"AGENTS.md", "CLAUDE.md", "CLAUDE.local.md"}
INSTRUCTION_DIRS = {".claude", ".agents"}


def instruction_files(tree: Path) -> list:
    """Files in the tree an agent would load without being asked."""
    found = []
    for dirpath, dirs, files in os.walk(tree):
        rel = Path(dirpath).relative_to(tree)
        for d in sorted(set(dirs) & INSTRUCTION_DIRS):
            found.append(str(rel / d) + "/")
        dirs[:] = [d for d in dirs if d not in INSTRUCTION_DIRS and d != ".git"]
        found += [str(rel / f) for f in sorted(set(files) & INSTRUCTION_NAMES)]
    if (tree / ".mcp.json").exists():
        found.append(".mcp.json")
    return sorted(found)


def export_tree(task: dict, dest: Path) -> Path:
    """The repository's files at the pinned commit, without its history, and
    without anything an agent loads by itself (refused, never silently kept)."""
    dest.mkdir(parents=True, exist_ok=False)
    if task.get("tree"):
        # a Tier 3 task (bench/PROPOSAL.md): a tree written for the bench, kept in the task's own folder
        src = Path(task["dir"]) / task["tree"]
        if not src.is_dir():
            raise SystemExit(f"{task.get('id', dest.name)}: tree {src} is not a folder")
        shutil.copytree(src, dest, dirs_exist_ok=True, symlinks=True)
    else:
        archive = git("-C", str(mirror(task["repo"])), "archive", task["sha"])
        subprocess.run(["tar", "-x", "-C", str(dest)], input=archive, check=True)
    strip_paths(dest, task.get("strip", []))
    left = instruction_files(dest)
    if left:
        raise SystemExit(f"{task.get('id', dest.name)}: the tree keeps files an agent loads by itself: {', '.join(left)}. Add them to task.json `strip`.")
    return dest


def arm_files(task: dict, arm: dict) -> dict:
    """{relative path: text} the arm adds to the tree."""
    files = {}
    if "claudemd" in arm.get("rules", []):
        # claudemd_file: a variant of the task's context file (h028's pointer arm); default the task's own
        files["CLAUDE.md"] = (task["dir"] / arm.get("claudemd_file", "claudemd.md")).read_text(encoding="utf-8")
    if arm.get("context_tree"):
        # a tree of context files, each at its own path (h030: what `readme sync` wrote, root and nested)
        src = task["dir"] / arm["context_tree"]
        if not src.is_dir():
            raise SystemExit(f"{task.get('id')}: context_tree {src} is not a folder")
        for p in sorted(src.rglob("*")):
            if p.is_file():
                files[str(p.relative_to(src))] = p.read_text(encoding="utf-8")
    if "vibegraph" in arm.get("rules", []):
        files[".vibegraph/constraints.json"] = (task["dir"] / "constraints.json").read_text(encoding="utf-8")
        # what VibeGraph leaves out of a tree too large for its hooks: said with every result
        ignore = task["dir"] / "vibegraphignore"
        if ignore.exists():
            files[".vibegraphignore"] = ignore.read_text(encoding="utf-8")
    return files


def prepare(task: dict, arm: dict, work: Path) -> Path:
    export_tree(task, work)
    for rel, text in arm_files(task, arm).items():
        p = work / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        if p.exists():
            text = p.read_text(encoding="utf-8").rstrip("\n") + "\n\n" + text
        p.write_text(text, encoding="utf-8")
    git("init", "-q", "-b", "main", cwd=work)
    git("add", "-A", cwd=work)
    git("commit", "-q", "-m", "initial", cwd=work)
    return work


def parent_copy(work: Path, dest: Path) -> Path:
    """The tree as the run started (the one commit), for the scoring phase."""
    dest.mkdir(parents=True, exist_ok=False)
    subprocess.run(["tar", "-x", "-C", str(dest)], input=git("-C", str(work), "archive", "HEAD"), check=True)
    return dest


def agent_diff(work: Path) -> dict:
    """What the agent changed: tracked and untracked files against the one commit.
    The index is a throwaway, so the tree the agent left is not touched."""
    index = work / ".git" / "vgbench-index"
    env = {**os.environ, **GIT_ENV, "GIT_INDEX_FILE": str(index)}
    run = lambda *a: subprocess.run(["git", *a], cwd=work, env=env, check=True, capture_output=True).stdout  # noqa: E731
    try:
        run("read-tree", "HEAD")
        run("add", "-A")
        patch = run("diff", "--cached", "--binary", "HEAD")
        names = run("diff", "--cached", "--name-status", "HEAD").decode("utf-8", "replace").split("\n")
        stat = run("diff", "--cached", "--numstat", "HEAD").decode("utf-8", "replace").split("\n")
    finally:
        index.unlink(missing_ok=True)
    files = [line.split("\t", 1)[-1] for line in names if line.strip()]
    ins = dels = 0
    for line in stat:
        parts = line.split("\t")
        if len(parts) == 3 and parts[0].isdigit() and parts[1].isdigit():
            ins, dels = ins + int(parts[0]), dels + int(parts[1])
    return {
        "patch": patch, "files": files, "insertions": ins, "deletions": dels,
        "vibegraph_files": [f for f in files if f.startswith(".vibegraph/")],
        "rules_file_changed": ".vibegraph/constraints.json" in files,
        "claudemd_changed": "CLAUDE.md" in files,
    }


def remove(path: Path):
    shutil.rmtree(path, ignore_errors=True)
