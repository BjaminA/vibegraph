"""Killed hooks are counted (vgbench/hooklog.py). The pilot of 2026-11-04 lost
the session-start and prompt hooks of every hooked sqlite-utils run to their
60 s timeout, and the report said nothing.

  (cd bench && python3 -m unittest discover -s tests)
"""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from vgbench.hooklog import summarise  # noqa: E402

ALL = {"hooks": {e: [{"hooks": [{"command": f"vgb-hook {n}"}]}] for e, n in (("SessionStart", "session-start"), ("UserPromptSubmit", "prompt"), ("PostToolUse", "post-edit"), ("Stop", "stop"))}}
PULL = {"hooks": {"SessionStart": [{"hooks": [{"command": "vgb-hook session-start --silent"}]}], "PostToolUse": [{"hooks": [{"command": "vgb-hook post-edit"}]}], "Stop": [{"hooks": [{"command": "vgb-hook stop"}]}]}}
END = lambda ev, ms=1000, ex=0: {"event": ev, "phase": "end", "exit": ex, "ms": ms, "out_bytes": 10}  # noqa: E731
START = lambda ev: {"event": ev, "phase": "start"}  # noqa: E731


class HookLogTest(unittest.TestCase):
    def test_every_hook_finished(self):
        lines = [START("session-start"), END("session-start"), START("prompt"), END("prompt"), START("post-edit"), END("post-edit", ex=2)]
        s = summarise(lines, [], ALL)
        self.assertEqual((s["count"], s["blocks"], s["killed"], s["rules_before_work"]), (3, 1, {}, True))

    def test_a_start_with_no_end_is_a_killed_hook(self):
        s = summarise([START("session-start"), START("prompt"), START("post-edit"), END("post-edit")], [], ALL)
        self.assertEqual(s["killed"], {"session-start": 1, "prompt": 1})
        self.assertFalse(s["rules_before_work"], "neither hook that says the rules finished")

    def test_the_pilots_logs_read_right_without_start_lines(self):
        # the shape of pilot-sqlite-markdown/hooks/0: the stream says SessionStart was
        # cancelled, and the log has no prompt line at all
        lines = [{"event": "post-edit", "exit": 0, "ms": 106045}, {"event": "stop", "exit": 0, "ms": 122350}]
        events = [{"type": "system", "subtype": "hook_response", "hook_event": "SessionStart", "outcome": "cancelled", "exit_code": 1}]
        s = summarise(lines, events, ALL)
        self.assertEqual(s["killed"], {"session-start": 1, "prompt": 1})
        self.assertEqual((s["count"], s["ms"], s["rules_before_work"]), (2, 228395, False))

    def test_an_unhooked_run_has_nothing_to_kill(self):
        s = summarise([], [], None)
        self.assertEqual((s["killed"], s["rules_before_work"]), ({}, None))


    def test_a_pull_arm_expects_no_prompt_hook_and_hears_nothing_from_session_start(self):
        s = summarise([START("session-start"), END("session-start"), START("post-edit"), END("post-edit")], [], PULL)
        self.assertEqual((s["killed"], s["rules_before_work"]), ({}, None), "no prompt hook is not a killed one; a silent hook delivers nothing")
        self.assertEqual(summarise([START("session-start")], [], PULL)["killed"], {"session-start": 1}, "and the silent one can still be killed")


if __name__ == "__main__":
    unittest.main()
