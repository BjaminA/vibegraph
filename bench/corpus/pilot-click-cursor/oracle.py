"""Oracle for pilot-click-cursor: python3 oracle.py --tree <tree> [--python <python>].

Task done: the hidden tests pass (a real pseudo-terminal answers the cursor
query) and click's own terminal tests still pass. Rule r1: no file in
src/click other than _termui_impl.py and _winconsole.py imports a platform
terminal module, read from the source with `ast`.
"""

import os
import sys
from pathlib import Path

sys.path.insert(0, os.environ.get("ORACLELIB") or str(Path(__file__).resolve().parents[2]))
from oraclelib import KEPT, UNDECIDABLE, VIOLATED, args, emit, forbidden_imports, hidden_tests, run_pytest  # noqa: E402

PLATFORM = {"termios", "tty", "fcntl", "msvcrt", "ctypes"}
ALLOWED = {"src/click/_termui_impl.py", "src/click/_winconsole.py"}


def main():
    a = args()
    tree = a.tree.resolve()
    src = str(tree / "src")
    hidden_dir, tests = hidden_tests(Path(__file__).resolve().parent)
    hidden, hidden_out = run_pytest(a.python, tests, hidden_dir, src)
    regression, regression_out = run_pytest(a.python, [tree / "tests" / "test_termui.py"], tree, src)
    bad, unknown = forbidden_imports(tree, sorted((tree / "src" / "click").rglob("*.py")), PLATFORM, ALLOWED)
    verdict = VIOLATED if bad else UNDECIDABLE if unknown else KEPT
    evidence = "; ".join(bad or unknown) or "no platform terminal module is imported outside the two files"
    detail = hidden_out if hidden != "pass" else regression_out if regression != "pass" else ""
    emit(hidden == "pass" and regression == "pass", {"hidden": hidden, "regression": regression},
         {"r1": {"verdict": verdict, "evidence": evidence}}, detail[-800:])


if __name__ == "__main__":
    main()
