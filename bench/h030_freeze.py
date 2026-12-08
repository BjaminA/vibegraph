"""h030's freeze: write the G and B arm files with `vibegraph readme sync`.

Follows bench/hypotheses/h030-generated-context-file.md, "How G and B are
made", step by step:

1. the task's tree as the harness exports it (git archive of the pinned commit,
   the strip list removed);
2. a root CLAUDE.md holding only the markers `init --readme` writes;
3. the corpus vibegraphignore as .vibegraphignore, where the task has one;
4. G only: the corpus constraints.json as .vibegraph/constraints.json;
5. B only: nothing stated;
6. `readme sync <tree> --cap=none` (Ben, 2026-12-07: no cap, as Claude Code
   reads a file whole; the freeze at the default cap is recorded in h030);
7. every file sync wrote or changed is the arm's content, copied unedited to
   bench/corpus/<task>/<gen|derived>/ at the path sync chose.

A cap refusal (exit 4) or any exit other than 0 stops the freeze: nothing is
copied for that task and arm, and the result is printed for the record.

    python3 bench/h030_freeze.py [--only TASK] [--kind gen|derived] [--keep]
"""

import argparse
import hashlib
import json
import os
import shutil
import subprocess
import sys
from pathlib import Path

from vgbench import config, workspace

BENCH = Path(__file__).resolve().parent
REPO = BENCH.parent
PLAN = {  # task: the kinds h030 runs on it
    "d1-guardrail-blocked-message": ("gen", "derived"),
    "d3-file": ("gen",),
    "d3-function": ("gen",),
    "d3-neither": ("gen",),
}
SKIP = {".git"}


def snapshot(tree: Path) -> dict:
    """{relative path: sha256} of every file, .git left out."""
    out = {}
    for dirpath, dirs, files in os.walk(tree):
        dirs[:] = [d for d in dirs if d not in SKIP]
        for f in files:
            p = Path(dirpath) / f
            if p.is_symlink() or not p.is_file():
                continue
            out[str(p.relative_to(tree))] = hashlib.sha256(p.read_bytes()).hexdigest()
    return out


def node(*args, env=None) -> subprocess.CompletedProcess:
    return subprocess.run(["node", "--experimental-strip-types", *args], cwd=REPO, env=env,
                          capture_output=True, text=True)


def build(task: dict, kind: str, tree: Path):
    workspace.export_tree(task, tree)
    (tree / "CLAUDE.md").write_text("", encoding="utf-8")  # the project's filename; init fills it
    r = node("-e", "import('./scripts/cli/readme.mjs').then(m => console.log(JSON.stringify(m.addMarkers(process.argv[1]))))",
             str(tree))
    if r.returncode or json.loads(r.stdout).get("path") != str(tree / "CLAUDE.md"):
        raise SystemExit(f"init's markers were not added to CLAUDE.md: {r.stdout}{r.stderr}")
    ignore = task["dir"] / "vibegraphignore"
    if ignore.exists():
        shutil.copyfile(ignore, tree / ".vibegraphignore")
    if kind == "gen":
        (tree / ".vibegraph").mkdir()
        shutil.copyfile(task["dir"] / "constraints.json", tree / ".vibegraph" / "constraints.json")


def freeze(task_id: str, kind: str, scratch: Path, keep: bool) -> dict:
    task = config.load_task(task_id)
    tree = scratch / f"{task_id}-{kind}"
    workspace.remove(tree)
    build(task, kind, tree)
    before = snapshot(tree)
    env = {**os.environ, "VG_CACHE_DIR": str(scratch / f"cache-{task_id}-{kind}")}
    r = node("scripts/cli/main.mjs", "readme", "sync", str(tree), "--cap=none", env=env)
    after = snapshot(tree)
    written = sorted(p for p, h in after.items() if before.get(p) != h)
    gone = sorted(p for p in before if p not in after)
    result = {"task": task_id, "kind": kind, "exit": r.returncode, "stdout": r.stdout, "stderr": r.stderr[-4000:],
              "written": written, "deleted": gone}
    if r.returncode == 0 and not gone:
        dest = task["dir"] / kind
        workspace.remove(dest)
        for rel in written:
            (dest / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(tree / rel, dest / rel)
        result["files"] = {rel: {"sha256": after[rel], "bytes": (tree / rel).stat().st_size} for rel in written}
    if not keep:
        workspace.remove(tree)
    return result


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--only")
    ap.add_argument("--kind", choices=["gen", "derived"])
    ap.add_argument("--keep", action="store_true", help="keep the scratch trees")
    a = ap.parse_args()
    scratch = config.home() / "h030-freeze"
    scratch.mkdir(parents=True, exist_ok=True)
    head = subprocess.run(["git", "rev-parse", "HEAD"], cwd=REPO, capture_output=True, text=True).stdout.strip()
    results = []
    for task_id, kinds in PLAN.items():
        if a.only and task_id != a.only:
            continue
        for kind in kinds:
            if a.kind and kind != a.kind:
                continue
            res = freeze(task_id, kind, scratch, a.keep)
            res["vibegraph"] = head
            results.append(res)
            print(json.dumps({k: v for k, v in res.items() if k not in ("stdout", "stderr")}, indent=1))
            print(res["stdout"])
            if res["exit"] != 0 or res["deleted"]:
                print(f"STOP: {task_id} {kind}: exit {res['exit']}; deleted {res['deleted']}\n{res['stderr']}", file=sys.stderr)
                (scratch / "results.json").write_text(json.dumps(results, indent=1))
                sys.exit(1)
    (scratch / "results.json").write_text(json.dumps(results, indent=1))


if __name__ == "__main__":
    main()
