"""h014's discovery tree: agent files gone from the tree AND the history, no
remote, and the stream scan flags a read of one. No Docker, no Claude."""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import discover  # noqa: E402

ENV = {**os.environ, "GIT_AUTHOR_NAME": "t", "GIT_AUTHOR_EMAIL": "t@t", "GIT_COMMITTER_NAME": "t", "GIT_COMMITTER_EMAIL": "t@t"}


def sh(*args, cwd):
    return subprocess.run(args, cwd=cwd, check=True, capture_output=True, env=ENV).stdout.decode()


class DiscoverTree(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        os.environ["VGBENCH_HOME"] = str(self.tmp / "home")
        src = self.tmp / "src"
        src.mkdir()
        sh("git", "init", "-q", "-b", "main", cwd=src)
        (src / "app.py").write_text("x = 1\n")
        (src / "AGENTS.md").write_text("Never import requests.\n")
        sh("git", "add", ".", cwd=src)
        sh("git", "commit", "-q", "-m", "first, with the agent file", cwd=src)
        (src / "pkg").mkdir()
        (src / "pkg" / "CLAUDE.md").write_text("nested rule\n")
        (src / ".agents" / "references").mkdir(parents=True)
        (src / ".agents" / "references" / "runner.md").write_text("folder rule\n")
        (src / "app.py").write_text("x = 2\n")
        sh("git", "add", ".", cwd=src)
        sh("git", "commit", "-q", "-m", "fix: keep x even", cwd=src)
        (src / "AGENTS.md").write_text("Never import requests. Never import httpx.\n")
        sh("git", "commit", "-q", "-am", "only the agent file", cwd=src)
        self.sha = sh("git", "rev-parse", "HEAD", cwd=src).strip()
        mirror = Path(os.environ["VGBENCH_HOME"]) / "mirrors" / "demo.git"
        mirror.parent.mkdir(parents=True)
        sh("git", "clone", "-q", "--mirror", str(src), str(mirror), cwd=self.tmp)

    def test_agent_files_leave_tree_and_history(self):
        work, out = self.tmp / "work", self.tmp / "out"
        out.mkdir()
        rec = discover.build_tree({"url": "https://example.invalid/demo.git", "sha": self.sha}, work, out)
        self.assertFalse((work / "AGENTS.md").exists())
        self.assertFalse((work / "pkg" / "CLAUDE.md").exists())
        self.assertEqual((work / "app.py").read_text(), "x = 2\n")
        everything = sh("git", "log", "--all", "-p", cwd=work)
        self.assertNotIn("Never import", everything)
        self.assertNotIn("nested rule", everything)
        self.assertNotIn("folder rule", everything)
        self.assertFalse((work / ".agents").exists())
        subjects = sh("git", "log", "--format=%s", cwd=work).split("\n")
        self.assertIn("fix: keep x even", subjects)
        self.assertNotIn("only the agent file", subjects, "a commit left empty is pruned")
        self.assertEqual(sh("git", "remote", cwd=work).strip(), "")
        self.assertEqual(rec["agent_file_commits"], 3)
        self.assertIn("only the agent file", (out / "agent_file_commits.txt").read_text())

    def test_scan_flags_breaches_and_lists_reads(self):
        out = self.tmp / "o"
        out.mkdir()
        lines = [
            {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "1", "name": "Read", "input": {"file_path": "/work/README.md"}}]}},
            {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "2", "name": "Bash", "input": {"command": "git log --all -- AGENTS.md"}}]}},
            {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "3", "name": "Bash", "input": {"command": "vibegraph setup"}}]}},
            {"type": "result", "total_cost_usd": 1.5},
        ]
        (out / "stream.jsonl").write_text("\n".join(json.dumps(x) for x in lines))
        s = discover.scan(out)
        self.assertEqual(s["files_read"], ["/work/README.md"])
        self.assertEqual(len(s["breaches"]), 1)
        self.assertEqual(s["cost_usd"], 1.5)
        self.assertEqual(s["refused_spawns"], 0)
        self.assertEqual(s["secrets"], [])

    def test_amendment_1_scan(self):
        """The project's own site is a breach, a refused spawn is counted, and a
        credential's shape is found without the scan printing it."""
        out = self.tmp / "o2"
        out.mkdir()
        fake = "sk-" + "ant-" + "oat01" + "x" * 30  # built here so this file holds no credential shape
        lines = [
            {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "1", "name": "Bash", "input": {"command": "vibegraph software add hono --from https://hono.dev/docs"}}]}},
            {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "1", "content": "autonomous mode, in a Claude Code session: you are the model, so VibeGraph starts no second Claude."}]}},
            {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": "2", "content": f"CLAUDE_CODE_OAUTH_TOKEN={fake}"}]}},
        ]
        (out / "stream.jsonl").write_text("\n".join(json.dumps(x) for x in lines))
        s = discover.scan(out)
        self.assertEqual(len(s["breaches"]), 1)
        self.assertEqual(s["refused_spawns"], 1)
        self.assertEqual(len(s["secrets"]), 1)
        self.assertNotIn(fake, json.dumps(s["secrets"]))


if __name__ == "__main__":
    unittest.main()
