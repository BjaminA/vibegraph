#!/usr/bin/env python3
"""h024 step 1: select and sample fix commits from the first half of a year.
Zero tokens. Nothing of the repository is run: git reads the mirror.

  python3 bench/h024_select.py [--repo mealie|rallly] [--n 60] [--seed 24]

Fixed in bench/hypotheses/h024-rules-from-fixes.md (2026-11-30): the year is
h016's (C0 = the first-parent commit at or before the pin minus 365 days, up
to the pin); the cut is the midpoint by first-parent commit count; a fix
commit is one in the first half whose subject holds fix, revert, regression
or hotfix as a word, or whose message closes an issue with a GitHub closing
keyword; up to n are sampled with the seed. Each sampled diff is written to
the bench cache for a classifying session, with lock files and generated
bundles left out and long diffs cut (both said in the file's header).
"""

import argparse
import datetime as dt
import json
import random
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench.config import home  # noqa: E402
from history_backtest import REPOS  # noqa: E402

WORD = re.compile(r"\b(fix|revert|regression|hotfix)\b", re.I)
CLOSES = re.compile(r"\b(close[sd]?|fix(e[sd])?|resolve[sd]?)\s*:?\s+#\d+", re.I)
SKIP = (":(exclude)*.lock", ":(exclude)*lock.json", ":(exclude)*lock.yaml", ":(exclude)*.min.js",
        ":(exclude)*.snap", ":(exclude)*.svg", ":(exclude)*.map")
MAX_LINES = 500


def git(mirror, *args):
    return subprocess.run(["git", "--git-dir", mirror, *args], check=True, capture_output=True,
                          text=True, errors="replace").stdout


def run(name, n, seed):
    repo = REPOS[name]
    mirror = str(home() / "mirrors" / repo["mirror"])
    pin_date = dt.datetime.fromisoformat(git(mirror, "show", "-s", "--format=%cI", repo["pin"]).strip())
    before = (pin_date - dt.timedelta(days=365)).isoformat()
    c0 = git(mirror, "rev-list", "-1", "--first-parent", f"--before={before}", repo["pin"]).strip()
    year = git(mirror, "rev-list", "--first-parent", "--reverse", f"{c0}..{repo['pin']}").split()
    cut = len(year) // 2
    first = year[:cut]
    fixes = []
    for sha in first:
        msg = git(mirror, "show", "-s", "--format=%s%n%b", sha)
        subject = msg.split("\n", 1)[0]
        if WORD.search(subject) or CLOSES.search(msg):
            fixes.append((sha, subject))
    rng = random.Random(seed)
    sample = sorted(rng.sample(fixes, min(n, len(fixes))), key=lambda f: first.index(f[0]))
    out = home() / "h024" / name
    out.mkdir(parents=True, exist_ok=True)
    index = []
    for i, (sha, subject) in enumerate(sample, 1):
        stat = git(mirror, "show", "--stat=120", "--format=", "--first-parent", "-m", sha)
        diff = git(mirror, "show", "--format=", "--first-parent", "-m", "-U6", sha, "--", ".", *SKIP)
        lines = diff.split("\n")
        cut_note = ""
        if len(lines) > MAX_LINES:
            cut_note = f"[diff cut: {MAX_LINES} of {len(lines)} lines shown]\n"
            lines = lines[:MAX_LINES]
        (out / f"{i:02d}.diff").write_text(
            f"commit {i:02d} {sha[:12]}\nsubject: {subject}\n"
            f"[lock files, snapshots, maps and minified bundles are left out of the diff]\n{cut_note}"
            f"--- files ---\n{stat}\n--- diff ---\n" + "\n".join(lines) + "\n", newline="\n")
        index.append({"i": i, "sha": sha[:12], "subject": subject})
    summary = {"repo": name, "pin": repo["pin"], "c0": c0[:12], "year_commits": len(year),
               "cut_at": year[cut][:12] if cut < len(year) else None, "first_half": len(first),
               "fix_commits": len(fixes), "sampled": len(sample), "seed": seed, "sample": index}
    (out / "index.json").write_text(json.dumps(summary, indent=1) + "\n", newline="\n")
    print(f"{name}: year {len(year)} commits, first half {len(first)}, fix commits {len(fixes)}, "
          f"sampled {len(sample)} -> {out}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", choices=sorted(REPOS))
    ap.add_argument("--n", type=int, default=60)
    ap.add_argument("--seed", type=int, default=24)
    a = ap.parse_args()
    for r in ([a.repo] if a.repo else sorted(REPOS)):
        run(r, a.n, a.seed)
