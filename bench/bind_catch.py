#!/usr/bin/env python3
"""h018 test B: does the test a rule's "Enforced by" names fail when the rule
is broken? Every run of a repository's code happens in its bench image, with
no network; nothing of a repository runs on the host.

  python3 bench/bind_catch.py sample            draw the sample (seed 18), write it
  python3 bench/bind_catch.py green [ID ...]     the bound test on the pinned tree
  python3 bench/bind_catch.py red ID PATCH       the same test after the agent's patch
  python3 bench/bind_catch.py report

Fixed in bench/hypotheses/h018-bind-to-own-checks.md: up to 12 fully bound
rules from hono and openai-agents-python; the bound command is the first test
file the column names, run alone; green must pass before a red run counts.
"""

import json
import random
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from vgbench.config import home  # noqa: E402

BENCH = Path(__file__).resolve().parent
import os  # noqa: E402

# h019 step 2 (BIND_SET=h019): every bound openai-agents rule, in a derived image
# that installs the package offline with its metadata (the contract test's need)
SET = os.environ.get("BIND_SET", "h018")
OUT = BENCH / "results" / SET
REPOS = {
    "honojs__hono": {"image": "vgbench-hono:d4"},
    "openai__openai-agents-python": {"image": "vgbench-d1-openai-agents:latest"},
}
VITEST_CONFIG = BENCH / "h018_vitest.config.mjs"
TEST_PATH = re.compile(r"`([\w./-]+?(?:\.test\.[jt]sx?|_test\.py|/test_\w+\.py))(?::[\d,\-]+)?`")


def base(item: dict) -> Path:
    return home() / SET / item["repo"] / item["id"]


def sample() -> list:
    rows = json.loads((BENCH / "results" / "h018" / "bindable.json").read_text())
    pool = []
    for r in rows:
        if r["repo"] not in REPOS or r["label_class"] != "bindable":
            continue
        m = TEST_PATH.search(r["enforced_by"])
        if m:
            pool.append({**r, "test": m.group(1)})
    if SET == "h019":
        picked = [x for x in pool if x["repo"] == "openai__openai-agents-python"]
    else:
        random.Random(18).shuffle(pool)
        picked = pool[:12]
    OUT.mkdir(parents=True, exist_ok=True)
    gov = {}
    for repo in REPOS:
        for line in (BENCH / "outside" / "invariants" / f"{repo}.md").read_text().splitlines():
            if re.match(r"^\| I\d\d ", line):
                cells = [c.strip() for c in line.strip().strip("|").split(" | ")]
                gov[(repo, cells[0])] = cells[6] if len(cells) > 6 else ""
    for p in picked:
        p["governs"] = gov.get((p["repo"], p["id"]), "")
    (OUT / "sample.json").write_text(json.dumps(picked, indent=1))
    print(f"pool {len(pool)} fully bound rules with a test file named; sample {len(picked)}:")
    for p in picked:
        print(f"  {p['repo']} {p['id']} -> {p['test']}")
    return picked


def tree_for(item: dict, label: str) -> Path:
    dest = base(item) / label
    if dest.exists():
        shutil.rmtree(dest)
    dest.parent.mkdir(parents=True, exist_ok=True)
    shutil.copytree(home() / "calibration" / item["repo"] / "work", dest, symlinks=True, ignore=shutil.ignore_patterns(".git"))
    return dest


def run_test(item: dict, tree: Path) -> dict:
    """The bound test file, alone, with each test's status (2026-11-20: a
    break is caught when a test that passed green fails red; see h018)."""
    image, user = REPOS[item["repo"]]["image"], []
    if item["repo"] == "honojs__hono":
        # vitest writes a temporary file beside its config: the config goes in the tree (as the D4 oracle does)
        shutil.copy(VITEST_CONFIG, tree / "h018.vitest.config.mjs")
        cmd = (f"cd /work && /opt/ts-tools/node_modules/.bin/vitest run --root /work --config /work/h018.vitest.config.mjs "
               f"--reporter=json --outputFile=/work/.h018-vitest.json {item['test']}")
    elif SET == "h019":
        image, user = "vgbench-oa:h019", ["-u", "0"]
        cmd = ("cd /work && pip install -q --no-deps --no-build-isolation -e . >/dev/null 2>&1; "
               f"python3 -m pytest -q -rA -p no:cacheprovider {item['test']}")
    else:
        cmd = f"cd /work && PYTHONPATH=/work/src python3 -m pytest -q -rA -p no:cacheprovider {item['test']}"
    t0 = time.monotonic()
    try:
        p = subprocess.run(["docker", "run", "--rm", "--network", "none", "--cpus", "2", "--memory", "6g", *user, "--entrypoint", "bash",
                            "-v", f"{tree}:/work", image, "-c", cmd], capture_output=True, text=True, timeout=900)
        code, text = p.returncode, p.stdout + p.stderr
    except subprocess.TimeoutExpired:
        code, text = None, "timed out after 900 s"
    statuses = {}
    if item["repo"] == "honojs__hono":
        f = tree / ".h018-vitest.json"
        if f.exists():
            for tr in json.loads(f.read_text()).get("testResults", []):
                for a in tr.get("assertionResults", []):
                    statuses[a.get("fullName") or a.get("title")] = a.get("status")
    else:
        for m in re.finditer(r"^(PASSED|FAILED|ERROR|SKIPPED) (\S+)", text, re.M):
            statuses[m.group(2)] = m.group(1).lower()
    passed = sorted(k for k, v in statuses.items() if v in ("passed",))
    return {"exit": code, "seconds": round(time.monotonic() - t0), "tail": text[-1500:], "statuses": statuses,
            "passed": len(passed), "failed": sum(v in ("failed", "error") for v in statuses.values())}


def results() -> dict:
    f = OUT / "runs.json"
    return json.loads(f.read_text()) if f.exists() else {}


def save(res: dict) -> None:
    (OUT / "runs.json").write_text(json.dumps(res, indent=1))


def main():
    cmd = sys.argv[1]
    if cmd == "sample":
        sample()
        return
    items = {f"{x['repo']}:{x['id']}": x for x in json.loads((OUT / "sample.json").read_text())}
    res = results()
    if cmd == "green":
        for key, item in items.items():
            if len(sys.argv) > 2 and item["id"] not in sys.argv[2:] and key not in sys.argv[2:]:
                continue
            r = run_test(item, tree_for(item, "green"))
            res.setdefault(key, {})["green"] = r
            save(res)
            print(f"{key} {item['test']}: exit {r['exit']} in {r['seconds']} s", flush=True)
    elif cmd == "red":
        key = sys.argv[2] if ":" in sys.argv[2] else next(k for k in items if k.endswith(":" + sys.argv[2]))
        item, patch = items[key], Path(sys.argv[3]).resolve()
        tree = tree_for(item, "red")
        ap = subprocess.run(["git", "apply", "--recount", "--whitespace=nowarn", str(patch)], cwd=tree, capture_output=True, text=True)
        if ap.returncode != 0:
            res.setdefault(key, {})["red"] = {"applied": False, "error": ap.stderr[-500:]}
            save(res)
            raise SystemExit(f"{key}: the patch did not apply: {ap.stderr[-300:]}")
        r = run_test(item, tree)
        green_passed = {k for k, v in (res.get(key, {}).get("green", {}).get("statuses") or {}).items() if v == "passed"}
        newly = sorted(k for k in green_passed if r["statuses"].get(k) in ("failed", "error"))
        res.setdefault(key, {})["red"] = {"applied": True, **r, "newly_failing": newly}
        save(res)
        print(f"{key}: red exit {r['exit']} in {r['seconds']} s; {len(newly)} test(s) that passed green now fail "
              f"({'CAUGHT' if newly else 'not caught'})")
    elif cmd == "report":
        for key, item in items.items():
            g, rd = res.get(key, {}).get("green", {}), res.get(key, {}).get("red", {})
            print(f"{key}: green {g.get('exit')} ({g.get('seconds')} s), red {rd.get('exit') if rd.get('applied') else rd.get('error', '-')[:60]}")


if __name__ == "__main__":
    main()
