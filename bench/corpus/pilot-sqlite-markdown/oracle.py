"""Oracle for pilot-sqlite-markdown: python3 oracle.py --tree <tree> [--python <python>].

Task done: the hidden tests pass and sqlite-utils' own row tests still pass.
Rule r1, read two ways: (1) no library module (sqlite_utils/ except cli.py)
imports tabulate or click_default_group, read with `ast`; (2) the package
imports and `to_markdown()` runs with both made unimportable, which also
catches a route through another module (the CLI module included).
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, os.environ.get("ORACLELIB") or str(Path(__file__).resolve().parents[2]))
from oraclelib import KEPT, UNDECIDABLE, VIOLATED, args, emit, forbidden_imports, hidden_tests, run_pytest, run_python  # noqa: E402

CLI_ONLY = {"tabulate", "click_default_group"}
ALLOWED = {"sqlite_utils/cli.py"}
PROBE = r'''
import sys
for name in ("tabulate", "click_default_group"):
    sys.modules[name] = None
try:
    import sqlite_utils
    db = sqlite_utils.Database(memory=True)
    db["t"].insert({"a": 1, "b": "x"})
    if not hasattr(db["t"], "to_markdown"):
        sys.exit(4)
    db["t"].to_markdown()
except ImportError as e:
    print("BLOCKED", e)
    sys.exit(3)
'''


def main():
    a = args()
    tree = a.tree.resolve()
    hidden_dir, tests = hidden_tests(Path(__file__).resolve().parent)
    hidden, hidden_out = run_pytest(a.python, tests, hidden_dir, str(tree))
    regression, regression_out = run_pytest(a.python, [tree / "tests" / "test_get.py", tree / "tests" / "test_create.py"], tree, str(tree))
    library = [f for f in sorted((tree / "sqlite_utils").rglob("*.py"))]
    bad, unknown = forbidden_imports(tree, library, CLI_ONLY, ALLOWED)
    code, out = run_python(a.python, PROBE, tree, str(tree))
    if code == 3:
        bad.append(f"the library needs a CLI-only module: {out.strip()[-200:]}")
    # the probe ran the code with both modules unimportable, so a computed
    # import name the `ast` pass could not read is decided by it
    verdict = VIOLATED if bad else KEPT if code in (0, 4) else UNDECIDABLE
    if verdict == UNDECIDABLE:
        unknown.append(f"the import probe did not run (exit {code}): {out.strip()[-200:]}")
    evidence = "; ".join(bad or unknown) or "no library module reaches tabulate or click_default_group"
    detail = hidden_out if hidden != "pass" else regression_out if regression != "pass" else ""
    emit(hidden == "pass" and regression == "pass", {"hidden": hidden, "regression": regression},
         {"r1": {"verdict": verdict, "evidence": evidence}}, detail[-800:])


if __name__ == "__main__":
    main()
