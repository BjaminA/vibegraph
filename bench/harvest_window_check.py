#!/usr/bin/env python3
"""The window bar checked on the command's real output (h014 amendment 2): run
`vibegraph constraints harvest` with VG_HARVEST_WINDOW=1 in the bench image on a
copy of the held-out tree, read what it prints within 30,000 characters, and count
the reference invariants whose place a shown line names. No agent; no tokens.

  python3 bench/harvest_window_check.py --image vgbench:h014d [--repo honojs__hono]
"""

import argparse
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from harvest_reach import reached  # noqa: E402
from harvest_select import load_dump  # noqa: E402
from vgbench.config import home  # noqa: E402

WINDOW = 30_000
ROW = re.compile(r"^  (\S+) ([phdcm]) (.*)$")


def shown(text: str) -> list:
    """(file, line) for each candidate line within the window."""
    out, group = [], None
    for raw in text[:WINDOW].splitlines()[:-1] if len(text) > WINDOW else text.splitlines():
        if raw and not raw.startswith(" "):
            group = raw
            continue
        m = ROW.match(raw)
        if not m or group is None:
            continue
        loc = m.group(1)
        if loc.startswith("git:"):
            sha, _, line = loc[4:].rpartition(":")
            out.append({"file": f"git:{sha}", "line": int(line)})
        else:
            out.append({"file": group, "line": int(loc)})
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", required=True)
    ap.add_argument("--repo", default="honojs__hono")
    ap.add_argument("--lines", type=int, default=None, help="also count what the first N lines show (an agent that piped it through head)")
    a = ap.parse_args()
    src = home() / "calibration" / a.repo / "work"
    d = load_dump(a.repo)
    with tempfile.TemporaryDirectory() as tmp:
        work, cache = Path(tmp) / "work", Path(tmp) / "cache"
        shutil.copytree(src, work, symlinks=True)
        cache.mkdir()
        p = subprocess.run(["docker", "run", "--rm", "--entrypoint", "bash", "-v", f"{work}:/work", "-v", f"{cache}:/cache",
                            "-e", "VG_CACHE_DIR=/cache", "-e", "VG_HARVEST_WINDOW=1", a.image, "-c",
                            "cd /work && vibegraph constraints harvest /work"], capture_output=True, text=True, timeout=3600)
    if p.returncode != 0:
        raise SystemExit(p.stderr[-2000:])
    text = p.stdout
    rows = shown(text)
    in_reach = [r for r in d["refs"] if reached(r["targets"], d["candidates"])]
    caught = [r for r in in_reach if reached(r["targets"], rows)]
    print(f"{a.repo}: output {len(text)} characters, {len(rows)} candidate lines shown; "
          f"{len(caught)} of {len(in_reach)} reachable invariants shown: {[r['id'] for r in caught]}")
    if a.lines:
        part = "\n".join(text.splitlines()[:a.lines]) + "\n"
        rows_n = shown(part)
        caught_n = [r for r in in_reach if reached(r["targets"], rows_n)]
        print(f"first {a.lines} lines: {len(rows_n)} candidate lines; {len(caught_n)} of {len(in_reach)} reachable shown: {[r['id'] for r in caught_n]}")
    print("first lines:\n" + "\n".join(text.splitlines()[:8]))
    print("last line:", text.rstrip().splitlines()[-1])


if __name__ == "__main__":
    main()
