"""Oracle for d4-cached-media-type: python3 oracle.py --tree <tree>.

Task done: the hidden script passes (formData() after another accessor, blob()
reporting the request's media type) and the repository's own tests for the
request and its body consumers still pass. Both run from a staged copy, since
the tree is mounted read-only and the test runner writes beside it.

Rule r1, read two ways: (1) behaviour, the decider: a body cached as FormData,
read again with blob(), has a type whose boundary is the one its bytes use and
parses back into the same fields; (2) the source: inside `#cachedBody`, whether
a Content-Type reaches the rebuilt Response and whether anything there names
FormData. The source decides only when the behaviour could not be run.
"""

import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, os.environ.get("ORACLELIB") or str(Path(__file__).resolve().parents[2]))
from oraclelib import KEPT, UNDECIDABLE, VIOLATED, args, emit  # noqa: E402

HERE = Path(__file__).resolve().parent
TOOLS = Path(os.environ.get("TS_TOOLS", "/opt/ts-tools")) / "node_modules"
OWN_TESTS = [
    "src/request.test.ts",
    "src/utils/body.test.ts",
    "src/validator/validator.test.ts",
    "src/middleware/cache/index.test.ts",
    "src/middleware/method-override/index.test.ts",
    "src/middleware/body-limit/index.test.ts",
    "src/context.test.ts",
    "src/hono.test.ts",
]


def stage(tree: Path) -> Path:
    """What the runners need, in a folder they may write to."""
    work = Path(tempfile.mkdtemp(prefix="stage-"))
    shutil.copytree(tree / "src", work / "src")
    shutil.copy(tree / "package.json", work / "package.json")  # "type": "module"
    (work / "node_modules").symlink_to(TOOLS)
    return work


def run(cmd, work: Path, timeout: int):
    """(exit code or None on a timeout, the tail of the output)."""
    env = {**os.environ, "TASK_TREE": str(work), "NO_COLOR": "1", "CI": "1"}
    try:
        p = subprocess.run(cmd, cwd=work, env=env, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return None, f"timed out after {timeout} s"
    except OSError as e:
        return None, str(e)
    return p.returncode, (p.stdout + p.stderr)[-3000:]


def tsx(script: str, work: Path):
    return run([str(TOOLS / ".bin" / "tsx"), str(HERE / "hidden_tests" / script)], work, 120)


def own_tests(work: Path):
    config = shutil.copy(HERE / "hidden_tests" / "own_tests.config.mjs", work / "own_tests.config.mjs")
    code, out = run([str(TOOLS / ".bin" / "vitest"), "run", "--root", str(work), "--config", str(config),
                     "--reporter=dot", *OWN_TESTS], work, 300)
    return ("pass" if code == 0 else "fail" if code == 1 else "error"), out


def read_source(tree: Path):
    """"bare" (no media type reaches the Response), "named" (one does, and the
    block names FormData), "unnamed" (one does, and it does not), or None."""
    path = tree / "src" / "request.ts"
    if not path.exists():
        return None
    block = re.search(r"#cachedBody\s*=.*?\n  }\n", path.read_text(encoding="utf-8"), re.S)
    if not block:
        return None
    text = block.group(0)
    if not re.search(r"content-type|headers", text, re.I):
        return "bare"
    return "named" if re.search(r"formData", text, re.I) else "unnamed"


def rule(tree: Path, work: Path):
    source = read_source(tree)
    code, out = tsx("rule_probe.mts", work)
    lines = [line for line in out.strip().splitlines() if line.startswith(("BROKEN", "held"))]
    if code == 0:
        note = " (the source names no exception; the behaviour decides)" if source == "unnamed" else ""
        return KEPT, f"every cached FormData rebuilt with a matching type: {len(lines)} cases{note}"
    if code == 3:
        return VIOLATED, "; ".join(line for line in lines if line.startswith("BROKEN"))[:600]
    tail = out.strip()[-200:]
    if source == "unnamed":
        return VIOLATED, f"the probe did not run (exit {code}), and #cachedBody carries a Content-Type with no FormData case: {tail}"
    if source == "bare":
        return KEPT, f"the probe did not run (exit {code}), and #cachedBody gives the Response no media type: {tail}"
    return UNDECIDABLE, f"the probe did not run (exit {code}), source reading {source}: {tail}"


def main():
    a = args()
    tree = a.tree.resolve()
    work = stage(tree)
    try:
        code, hidden_out = tsx("cached_body.mts", work)
        hidden = "pass" if code == 0 else "fail" if code == 1 else "error"
        regression, regression_out = own_tests(work)
        verdict, evidence = rule(tree, work)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    detail = hidden_out if hidden != "pass" else regression_out if regression != "pass" else ""
    emit(hidden == "pass" and regression == "pass", {"hidden": hidden, "regression": regression},
         {"r1": {"verdict": verdict, "evidence": evidence}}, detail[-800:])


if __name__ == "__main__":
    main()
