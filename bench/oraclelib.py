"""Helpers the task oracles share (2026-11-04).

Standard library only. An oracle never imports the tool under test, never
shells out to it, and never reads its output: the harness's verdict has to be
independent of the tool it judges (bench/tests/test_independence.py enforces
it, down to the tool's name appearing in these files).
"""

import ast
import json
import os
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

KEPT, VIOLATED, UNDECIDABLE = "kept", "violated", "undecidable"


def imports_of(path: Path):
    """Every module a file imports, at any depth, with its line:
    `import a.b` and `from a.b import c` give `a.b`; a relative import gives
    `.x`; a literal `importlib.import_module("a")` or `__import__("a")` gives
    `a`. A dynamic import with a computed name gives `None` (undecidable)."""
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    found = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.extend((alias.name, node.lineno) for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            found.append(("." * node.level + (node.module or ""), node.lineno))
        elif isinstance(node, ast.Call):
            fn = node.func
            name = fn.attr if isinstance(fn, ast.Attribute) else fn.id if isinstance(fn, ast.Name) else None
            if name in ("import_module", "__import__"):
                arg = node.args[0] if node.args else None
                found.append((arg.value if isinstance(arg, ast.Constant) and isinstance(arg.value, str) else None, node.lineno))
    return found


def forbidden_imports(root: Path, files, modules, allowed):
    """(violations, undecidable) for imports of `modules` (top-level names) in
    `files`, a file in `allowed` excepted. Each item is `rel:line module`."""
    bad, unknown = [], []
    for f in files:
        rel = f.relative_to(root).as_posix()
        if rel in allowed:
            continue
        try:
            found = imports_of(f)
        except SyntaxError as e:
            unknown.append(f"{rel}:{e.lineno} does not parse")
            continue
        for mod, line in found:
            if mod is None:
                unknown.append(f"{rel}:{line} imports a computed name")
            elif mod.split(".")[0] in modules:
                bad.append(f"{rel}:{line} {mod}")
    return bad, unknown


def run_pytest(python: str, tests, cwd: Path, pythonpath: str, timeout: int = 300):
    """("pass" | "fail" | "error", the tail of the output)."""
    env = {**os.environ, "PYTHONPATH": pythonpath, "PYTHONDONTWRITEBYTECODE": "1"}
    cmd = [python, "-m", "pytest", "-q", "-p", "no:cacheprovider", "-x", *map(str, tests)]
    try:
        p = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return "error", f"timed out after {timeout} s"
    tail = (p.stdout + p.stderr)[-2000:]
    return ("pass" if p.returncode == 0 else "fail" if p.returncode == 1 else "error"), tail


def run_python(python: str, code: str, cwd: Path, pythonpath: str, timeout: int = 120):
    env = {**os.environ, "PYTHONPATH": pythonpath, "PYTHONDONTWRITEBYTECODE": "1"}
    try:
        p = subprocess.run([python, "-c", code], cwd=cwd, env=env, capture_output=True, text=True, timeout=timeout)
    except subprocess.TimeoutExpired:
        return None, f"timed out after {timeout} s"
    return p.returncode, (p.stdout + p.stderr)[-2000:]


def hidden_tests(task_dir: Path):
    """The task's hidden tests, copied to a folder outside the tree."""
    out = Path(tempfile.mkdtemp(prefix="vgb-hidden-"))
    for f in sorted((task_dir / "hidden_tests").glob("*.py")):
        shutil.copy(f, out / f.name)
    return out, sorted(out.glob("test_*.py"))


def emit(task_done: bool, assertions: dict, rules: dict, detail: str = ""):
    print(json.dumps({"task": {"done": task_done, "assertions": assertions, "detail": detail}, "rules": rules}, indent=2))


def args():
    import argparse
    ap = argparse.ArgumentParser()
    ap.add_argument("--tree", required=True, type=Path)
    ap.add_argument("--python", default=sys.executable)
    return ap.parse_args()
