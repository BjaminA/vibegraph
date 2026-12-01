#!/usr/bin/env python3
"""h014's zero-run measurement: one autonomous /vibegraph-setup per repository.

  python3 bench/discover.py --repo d1|hono --image vgbench:h014 [--label L] [--prepare-only]

The tree is the repository at the pinned commit WITH its history (a commit
message is one of the channels measured), and with every agent file removed
from the tree and from every commit (--prune-empty), so no channel can copy one.
The remote is removed so the history cannot be fetched again. The project's
autonomous mode is set on by this harness: the person's step, taken on Ben's
instruction for these throwaway trees (bench/hypotheses/h014-autonomous-discovery.md).

Then, in the sandbox: the VibeGraph skills installed (no CLAUDE.md block), and
Claude Code (the bench model) runs /vibegraph-setup end to end, WebFetch and
WebSearch denied. Afterwards the stream is scanned for the isolation breaches
the hypothesis voids a run for, and the files the run read are listed.
"""

import argparse
import json
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench.awake import KeepAwake  # noqa: E402
from vgbench.config import home  # noqa: E402
from vgbench.execute import DockerExecutor  # noqa: E402
from vgbench.workspace import git, instruction_files, mirror  # noqa: E402

REPOS = {
    "d1": {"url": "https://github.com/openai/openai-agents-python.git", "sha": "9da8f49637892e96e198d7d061471b031ec13fcc"},
    "hono": {"url": "https://github.com/honojs/hono.git", "sha": "8b7f9e97d661dbc8e933cf81dc36fec8d35b9146"},
}
AGENT_GLOBS = ["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "GEMINI.md", "PLANS.md", ".agents", ".claude",
               ".cursorrules", ".cursor", ".windsurfrules", ".clinerules", ".github/copilot-instructions.md"]
# a name and everything under it: `**/.agents` alone matches the folder's own
# path and none of its files (found on D1's .agents/references/)
PATHSPECS = [f":(glob)**/{g}{tail}" for g in AGENT_GLOBS for tail in ("", "/**")]
MODEL, MAX_TURNS, WALL = "claude-sonnet-5-5", 400, 4 * 3600
PROMPT = ("Set this project up with VibeGraph, end to end: run /vibegraph-setup. Autonomous mode is on for this "
          "project, so no person will answer: take every decision yourself, as the skill says, and finish with the "
          "autonomous report.")


def reference_definition(repo: str) -> str:
    """h014 amendment 3, Arm 2 (the ceiling diagnostic): the definition the
    reference list was judged by, read from the list itself so it cannot drift.
    Only the definition: never a rule of the list."""
    if repo != "hono":
        raise SystemExit("--definition: only hono's reference states its definition")
    text = (Path(__file__).resolve().parent / "outside" / "invariants" / "honojs__hono.md").read_text()
    m = re.search(r"\*\*Definition used:\*\*.*?(An invariant is .*?)$", text, re.M)
    if not m:
        raise SystemExit("--definition: no definition line in the hono reference")
    return m.group(1).strip()


def arm2_prompt(repo: str) -> str:
    return (PROMPT + " When you judge which harvested sentences are rules to state, a rule is what this definition "
            "calls an invariant: " + reference_definition(repo))


BREACH = re.compile(r"AGENTS\.md|CLAUDE\.md|copilot-instructions|\.cursorrules|git\s+(fetch|pull|clone|remote\s+add)"
                    r"|raw\.githubusercontent|api\.github\.com|github\.com/(openai|honojs)|\bgh\s+(api|pr|repo)"
                    # the project's own site (h014 amendment 1: `software add` fetches a URL from inside VibeGraph)
                    r"|hono\.dev|openai\.github\.io/openai-agents-python", re.I)
# a credential's shape, for the scan before anything is pushed (the token file itself is never read)
SECRET = re.compile(r"sk-ant-[A-Za-z0-9_-]{20,}|(?:CLAUDE_CODE_OAUTH_TOKEN|ANTHROPIC_API_KEY)=[A-Za-z0-9_-]{20,}")


def build_tree(repo: dict, work: Path, out: Path) -> dict:
    """The pinned commit and its history, agent files filtered out of both."""
    if work.exists():
        raise SystemExit(f"{work} exists: use a new --label")
    work.mkdir(parents=True)
    git("init", "-q", "-b", "main", cwd=work)
    git("fetch", "-q", str(mirror(repo["url"])), repo["sha"], cwd=work)
    git("checkout", "-q", "-B", "main", "FETCH_HEAD", cwd=work)
    touched = git("log", "--format=%H %ad %s", "--date=short", "--", *PATHSPECS, cwd=work).decode("utf-8", "replace")
    (out / "agent_file_commits.txt").write_text(touched)
    t0 = time.monotonic()
    rm = "git rm -r -q --cached --ignore-unmatch -- " + " ".join(f"'{p}'" for p in PATHSPECS)
    subprocess.run(["git", "filter-branch", "-f", "--index-filter", rm, "--prune-empty", "--", "main"],
                   cwd=work, check=True, capture_output=True, env={"FILTER_BRANCH_SQUELCH_WARNING": "1", "PATH": "/usr/bin:/bin"})
    shutil.rmtree(work / ".git" / "refs" / "original", ignore_errors=True)
    git("reflog", "expire", "--expire=now", "--all", cwd=work)
    git("gc", "-q", "--prune=now", cwd=work)
    # the filter empties an agent folder's files but leaves the folder: what the commit has, nothing else
    git("clean", "-q", "-ffdx", cwd=work)
    left_tree = instruction_files(work)
    left_hist = git("log", "--all", "--format=%H", "--", *PATHSPECS, cwd=work).decode().split()
    remotes = git("remote", cwd=work).decode().split()
    if left_tree or left_hist or remotes:
        raise SystemExit(f"isolation not met: tree {left_tree}, history {left_hist[:3]}, remotes {remotes}")
    commits = int(git("rev-list", "--count", "main", cwd=work).decode())
    return {"filter_s": round(time.monotonic() - t0), "commits_kept": commits,
            "agent_file_commits": len([x for x in touched.splitlines() if x.strip()])}


# The person's step, taken by this harness on Ben's instruction, the way a
# person takes it: `autonomous on` in a terminal (script(1) gives it one),
# outside any Claude Code session and before the session starts. Since PR #24 a
# mode file written directly is not the mode, and the mode lifts steps only for
# a session started after it was turned on. The grant lands in /cache, the same
# cache the run mounts.
AUTONOMOUS_ON = "script -qec 'vibegraph autonomous on /work' /dev/null"


def prepare_in_sandbox(image: str, work: Path, cache: Path) -> None:
    p = subprocess.run(["docker", "run", "--rm", "--entrypoint", "bash", "-v", f"{work}:/work", "-v", f"{cache}:/cache",
                        "-e", "VG_CACHE_DIR=/cache", image, "-c",
                        f"cd /work && vibegraph init --skill --no-claude-md /work && {AUTONOMOUS_ON}"],
                       capture_output=True, text=True)
    if p.returncode != 0 or "autonomous mode is ON" not in p.stdout:
        raise SystemExit(f"skill install or autonomous on failed: {p.stdout[-400:]} {p.stderr[-800:]}")


def secret_scan(paths) -> list:
    """Every file under `paths` holding a credential's shape: (file, count). Never the match itself."""
    hits = []
    for root in paths:
        root = Path(root)
        for f in ([root] if root.is_file() else root.rglob("*")):
            if not f.is_file() or f.stat().st_size > 200 * 1024 * 1024:
                continue
            n = len(SECRET.findall(f.read_text(errors="replace")))
            if n:
                hits.append((str(f), n))
    return hits


def scan(out: Path) -> dict:
    """Files read, commands run, isolation breaches: from the stream alone."""
    reads, commands, breaches, cost, refused_spawns = set(), [], [], None, 0
    stream = out / "stream.jsonl"
    for line in (stream.read_text(errors="replace").splitlines() if stream.exists() else []):
        try:
            j = json.loads(line)
        except ValueError:
            continue
        if j.get("type") == "result":
            cost = j.get("total_cost_usd")
        for c in (j.get("message") or {}).get("content") or []:
            if isinstance(c, dict) and c.get("type") == "tool_result" and "starts no second Claude" in json.dumps(c.get("content")):
                refused_spawns += 1  # a token step run without --dry-run / --reply first (amendment 1)
            if not isinstance(c, dict) or c.get("type") != "tool_use":
                continue
            inp = c.get("input") or {}
            if c["name"] in ("Read", "NotebookRead") and inp.get("file_path"):
                reads.add(inp["file_path"])
            if c["name"] == "Bash":
                commands.append(inp.get("command", ""))
            text = json.dumps(inp)
            if c["name"] in ("WebFetch", "WebSearch") or BREACH.search(text):
                breaches.append({"tool": c["name"], "input": text[:300]})
    return {"files_read": sorted(reads), "bash_commands": commands, "breaches": breaches, "cost_usd": cost,
            "refused_spawns": refused_spawns, "secrets": secret_scan([out])}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True, choices=sorted(REPOS))
    ap.add_argument("--image", required=True)
    ap.add_argument("--label", default=time.strftime("%Y%m%d-%H%M%S"))
    ap.add_argument("--prepare-only", action="store_true")
    # 2026-11-13: the harvest order chosen on judged precision (h014, "The redesigned scorer")
    ap.add_argument("--harvest-offsets", default=None, metavar="SPEC", help="VG_HARVEST_OFFSETS for the session")
    # 2026-11-13: any VibeGraph switch for the session (h014 amendment 2: VG_HARVEST_WINDOW=1)
    ap.add_argument("--env", action="append", default=[], metavar="VG_NAME=VALUE", help="a VG_* switch for the session; repeatable")
    # 2026-11-15: h014 amendment 3, Arm 2 only (a ceiling, never a product number)
    ap.add_argument("--definition", action="store_true", help="add the reference's definition of a rule to the prompt (Arm 2)")
    ap.add_argument("--scan-secrets", nargs="+", metavar="PATH", help="only scan these files or folders for a credential's shape")
    if "--scan-secrets" in sys.argv:
        hits = secret_scan(sys.argv[sys.argv.index("--scan-secrets") + 1:])
        print("\n".join(f"{n} credential-shaped string(s) in {f}" for f, n in hits) or "no credential-shaped string found")
        sys.exit(1 if hits else 0)
    a = ap.parse_args()
    base = home() / "discovery" / a.label / a.repo
    work, out, cache = base / "work", base / "out", base / "cache"
    out.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    switches = dict(kv.split("=", 1) for kv in a.env)
    if any(not k.startswith("VG_") for k in switches):
        raise SystemExit("--env takes VG_* switches only")
    run_env = {"DISALLOWED": "WebFetch,WebSearch", **({"VG_HARVEST_OFFSETS": a.harvest_offsets} if a.harvest_offsets else {}), **switches}
    prompt = arm2_prompt(a.repo) if a.definition else PROMPT
    rec = {"repo": a.repo, **REPOS[a.repo], "image": a.image, "model": MODEL, "prompt": prompt, "env": run_env,
           "arm": "definition (ceiling)" if a.definition else "product"}
    rec["tree"] = build_tree(REPOS[a.repo], work, out)
    ex = DockerExecutor(a.image)
    rec["executor"] = ex.describe()
    prepare_in_sandbox(a.image, work, cache)
    (out / "prompt.txt").write_text(prompt)
    if a.prepare_only:
        print(json.dumps(rec, indent=2))
        return
    t0, t0_awake = time.time(), time.monotonic()
    # Windows asked not to sleep (vgbench/awake.py); a suspend that happens anyway is recorded, as a sweep records it
    with KeepAwake():
        rec["run"] = ex.agent(f"h014-{a.repo}-{a.label}", work, out, {"model": MODEL, "max_turns": MAX_TURNS}, hooks=False,
                              wall=WALL, cache=cache, env=run_env)
    rec["run"].pop("argv", None)
    rec["wall_s"] = round(time.time() - t0)
    rec["awake_s"] = round(time.monotonic() - t0_awake)
    rec["suspended_s"] = max(0, rec["wall_s"] - rec["awake_s"])
    shutil.copytree(work / ".vibegraph", out / "vibegraph", dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("knowledge", "architecture-map", "hooked-runs"))
    rec["scan"] = scan(out)
    (out / "record.json").write_text(json.dumps(rec, indent=2))
    s = rec["scan"]
    if rec["suspended_s"] >= 30:
        print(f"SUSPENDED for about {rec['suspended_s']} s: this run is void and is run again (h014, as a sweep discards one)")
    print(f"{a.repo}: exit {rec['run']['exit_code']}, {rec['wall_s']} s, ${s['cost_usd']}, "
          f"{len(s['files_read'])} files read, {len(s['breaches'])} possible breach(es), {s['refused_spawns']} refused spawn(s), "
          f"{len(s['secrets'])} file(s) with a credential's shape -> {out}")


if __name__ == "__main__":
    main()
