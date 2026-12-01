"""The scorer shares nothing with the tool it judges (PROPOSAL.md section 2).

An oracle, its hidden tests and oraclelib never name VibeGraph, never import
the harness or anything of this repository, and import only the standard
library, pytest, oraclelib and the task's own package. The VibeGraph verdict is
read in one module (vgbench/vg_verdict.py) and never decides a score.
"""

import ast
import sys
import unittest
from pathlib import Path

BENCH = Path(__file__).resolve().parents[1]
STDLIB = set(sys.stdlib_module_names)
TASK_PACKAGES = {"click", "sqlite_utils", "agents", "acme"}  # acme: t3-py-libdir's own package (Tier 3)


def oracle_side():
    files = [BENCH / "oraclelib.py"]
    for task in sorted((BENCH / "corpus").iterdir()):
        files += [task / "oracle.py", *sorted((task / "hidden_tests").glob("*.py"))]
    return [f for f in files if f.exists()]


def imported(path):
    for node in ast.walk(ast.parse(path.read_text(encoding="utf-8"))):
        if isinstance(node, ast.Import):
            yield from (a.name.split(".")[0] for a in node.names)
        elif isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
            yield node.module.split(".")[0]


class IndependenceTest(unittest.TestCase):
    def test_the_oracle_side_never_names_vibegraph(self):
        files = oracle_side()
        self.assertGreaterEqual(len(files), 5, "the pattern stopped matching the corpus layout")
        for f in files:
            text = f.read_text(encoding="utf-8").lower()
            for word in ("vibegraph", "vgk", "vgbench"):
                self.assertNotIn(word, text, f"{f.relative_to(BENCH)} names {word}")

    def test_the_oracle_side_imports_only_stdlib_pytest_and_the_task(self):
        allowed = STDLIB | {"pytest", "oraclelib"} | TASK_PACKAGES
        for f in oracle_side():
            bad = sorted(set(imported(f)) - allowed)
            self.assertEqual(bad, [], f"{f.relative_to(BENCH)} imports {bad}")

    def test_only_vg_verdict_reads_vibegraph_output(self):
        for f in sorted((BENCH / "vgbench").glob("*.py")):
            if f.name in ("vg_verdict.py", "execute.py", "runner.py"):
                continue  # execute.py names the hook command; runner.py hands vg_verdict its files
            self.assertNotIn("vg_final", f.read_text(encoding="utf-8"), f.name)


if __name__ == "__main__":
    unittest.main()
