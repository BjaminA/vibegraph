"""The pull arm's record (vgbench/toollog.py): every tool call accounted for.

A tool that silently returns nothing under load is the pull-side version of a
cancelled hook, and the pilot showed cancelled hooks went unrecorded.

  (cd bench && python3 -m unittest discover -s tests)
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from vgbench.config import load_arms, uses_vibegraph  # noqa: E402
from vgbench.execute import hook_settings  # noqa: E402
from vgbench.toollog import PREFIX, summarise  # noqa: E402


def use(i, tool, name="ToolX"):
    return {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": i, "name": PREFIX + tool, "input": {"query": "x"}}]}}


def answer(i, text, error=False):
    return {"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": i, "content": [{"type": "text", "text": text}], "is_error": error}]}}


START = lambda n, tool, at: {"phase": "start", "n": n, "tool": tool, "at": at}  # noqa: E731
END = lambda n, tool, at, code=0, size=100: {"phase": "end", "n": n, "tool": tool, "at": at, "exit": code, "ms": 10, "out_chars": size}  # noqa: E731
EDIT = lambda at, code=0: {"event": "post-edit", "phase": "end", "tool": "Edit", "tree_moved": True, "exit": code, "at": at}  # noqa: E731


class ToolLogTest(unittest.TestCase):
    def test_a_run_that_called_nothing_says_so(self):
        s = summarise([], [], [EDIT(5)])
        self.assertEqual((s["called"], s["count"], s["calls"]), (False, 0, []))

    def test_when_each_call_came(self):
        lines = [START("a", "rules", 1), END("a", "rules", 2), START("b", "check", 6), END("b", "check", 7),
                 START("c", "threads", 11), END("c", "threads", 12), START("d", "check", 21), END("d", "check", 22)]
        hooks = [EDIT(5, 2), EDIT(10), EDIT(20)]  # a block at 5, edits at 10 and 20
        s = summarise(lines, [use("1", "rules"), answer("1", "abc")], hooks)
        self.assertEqual([c["when"] for c in s["calls"]], ["before-first-edit", "after-block", "between-edits", "at-end"])

    def test_a_bash_call_counts_as_an_edit_only_if_the_tree_moved(self):
        ls = {"event": "post-edit", "phase": "end", "tool": "Bash", "tree_moved": False, "exit": 0, "at": 1}
        s = summarise([START("a", "rules", 2), END("a", "rules", 3)], [], [ls])
        self.assertEqual(s["calls"][0]["when"], "before-first-edit")

    def test_a_killed_call_and_an_errored_one_are_named(self):
        lines = [START("a", "check", 1), START("b", "rules", 2), END("b", "rules", 3, code=1)]
        s = summarise(lines, [use("1", "check"), use("2", "rules"), answer("2", "boom", error=True)], [])
        self.assertEqual(s["by_outcome"], {"killed": 1, "errored": 1})
        self.assertEqual(s["unanswered"], 1, "the stream shows a call that never came back")

    def test_what_the_model_got_is_kept_beside_what_the_tool_produced(self):
        s = summarise([START("a", "threads", 1), END("a", "threads", 2, size=5000)], [use("1", "threads"), answer("1", "x" * 400)], [])
        c = s["calls"][0]
        self.assertEqual((c["out_chars"], c["delivered_chars"]), (5000, 400), "a cut by Claude Code's own limit shows")
        self.assertEqual((s["result_chars"], s["result_tokens_est"]), (400, 100))

    def test_a_call_the_wrapper_never_saw_is_counted(self):
        s = summarise([], [use("1", "rules"), answer("1", "denied", error=True)], [])
        self.assertEqual((s["count"], s["never_reached_wrapper"]), (1, 1))

    def test_a_tool_search_for_them_is_counted(self):
        e = {"type": "assistant", "message": {"content": [{"type": "tool_use", "id": "9", "name": "ToolSearch", "input": {"query": "select:mcp__vibegraph-tools__vibegraph_rules"}}]}}
        self.assertEqual(summarise([], [e], [])["tool_search"], 1)


class ArmsTest(unittest.TestCase):
    def test_the_pull_arms_hold_enforcement_and_drop_delivery(self):
        arms = load_arms()["arms"]
        for name in ("tools", "tools+claudemd"):
            hooks = hook_settings(arms[name]["hooks"], arms[name]["silent_hooks"])["hooks"]
            self.assertEqual(sorted(hooks), ["PostToolUse", "SessionStart", "Stop"], "no prompt hook")
            self.assertIn("--silent", hooks["SessionStart"][0]["hooks"][0]["command"], "session-start takes the baseline and says nothing")
            self.assertNotIn("--silent", hooks["PostToolUse"][0]["hooks"][0]["command"])
            self.assertTrue(uses_vibegraph(arms[name]))
        self.assertEqual(sorted(hook_settings()["hooks"]), ["PostToolUse", "SessionStart", "Stop", "UserPromptSubmit"], "the hooks arm is unchanged")
        self.assertFalse(uses_vibegraph(arms["plain"]))


if __name__ == "__main__":
    unittest.main()
