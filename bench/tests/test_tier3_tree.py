"""A Tier 3 task keeps its tree in its own folder (task.json `tree`): the harness
copies it instead of a repository's commit, a content hash stands for the sha,
and an agent file left in it is refused as it is for a real repository."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from vgbench.config import load_task  # noqa: E402
from vgbench.workspace import export_tree  # noqa: E402


def make(corpus: Path, files: dict) -> None:
    d = corpus / "t3-demo"
    (d / "tree").mkdir(parents=True)
    for rel, text in files.items():
        p = d / "tree" / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)
    (d / "task.json").write_text(json.dumps({"id": "t3-demo", "tier": 3, "tree": "tree"}))
    (d / "rules.json").write_text(json.dumps({"rules": []}))
    (d / "prompt.txt").write_text("do it")


class Tier3Tree(unittest.TestCase):
    def test_copied_with_a_content_hash(self):
        with tempfile.TemporaryDirectory() as tmp:
            corpus = Path(tmp) / "corpus"
            make(corpus, {"src/a.ts": "export const A = 1\n", "package.json": "{}\n"})
            t = load_task("t3-demo", corpus)
            self.assertTrue(t["sha"].startswith("tree-"))
            self.assertEqual(t["repo"], "tier3:t3-demo")
            dest = export_tree(t, Path(tmp) / "work")
            self.assertEqual((dest / "src/a.ts").read_text(), "export const A = 1\n")
            (corpus / "t3-demo" / "tree" / "src/a.ts").write_text("export const A = 2\n")
            self.assertNotEqual(load_task("t3-demo", corpus)["sha"], t["sha"], "an edit to the tree changes its hash")

    def test_an_agent_file_in_the_tree_is_refused(self):
        with tempfile.TemporaryDirectory() as tmp:
            corpus = Path(tmp) / "corpus"
            make(corpus, {"src/a.ts": "x\n", "AGENTS.md": "rules\n"})
            with self.assertRaises(SystemExit):
                export_tree(load_task("t3-demo", corpus), Path(tmp) / "work")


if __name__ == "__main__":
    unittest.main()
