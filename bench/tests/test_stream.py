"""Discard or score: every kind of unfinished run, read from the stream alone."""

import sys
import json
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from vgbench.stream import classify, summarise  # noqa: E402

INIT = {"type": "system", "subtype": "init", "session_id": "s", "model": "m", "claude_code_version": "2.1.318"}


def result(**kw):
    return {"type": "result", "subtype": "success", "is_error": False, "result": "Done.", "total_cost_usd": 0.4, "num_turns": 7, **kw}


def say(text):
    return {"type": "assistant", "message": {"content": [{"type": "text", "text": text}]}}


class ClassifyTest(unittest.TestCase):
    def kind(self, events, exit_code=0, timed_out=False):
        c = classify(events, exit_code, timed_out)
        return c["kind"] if c["truncated"] else "finished"

    def test_finished(self):
        self.assertEqual(self.kind([INIT, result()]), "finished")

    def test_each_unfinished_kind(self):
        self.assertEqual(self.kind([INIT], timed_out=True), "timeout")
        self.assertEqual(self.kind([INIT], exit_code=1), "no-result")
        self.assertEqual(self.kind([INIT, say("API Error: 529 Overloaded")], exit_code=1), "api-error")
        self.assertEqual(self.kind([INIT, result(subtype="error_max_turns")]), "max-turns")
        self.assertEqual(self.kind([INIT, result(is_error=True, result="Claude AI usage limit reached|1762300000")]), "usage-limit")
        self.assertEqual(self.kind([INIT, result(is_error=True, result="API Error: 429 rate_limit_error")]), "rate-limit")
        self.assertEqual(self.kind([INIT, result(is_error=True, result="Failed to authenticate. API Error: 401 Invalid bearer token")]), "auth-error")
        self.assertEqual(self.kind([INIT, result(is_error=True, result="Prompt is too long")]), "context-overflow")
        self.assertEqual(self.kind([INIT, result(subtype="error_during_execution", is_error=True, result="")]), "execution-error")
        self.assertEqual(self.kind([INIT, result()], exit_code=1), "nonzero-exit")

    def test_a_limit_message_reported_as_success_is_still_a_limit(self):
        self.assertEqual(self.kind([INIT, result(result="Claude AI usage limit reached|1762300000")]), "usage-limit")

    def test_the_cli_usage_limit_field_is_read_whatever_the_text_says(self):
        # a real result line (2026-11-05): "You've hit your 5-hour limit" read execution-error
        r = json.loads((Path(__file__).resolve().parent / "fixture_usage_limit_result.json").read_text())
        self.assertEqual(classify([r], 1, False)["kind"], "usage-limit")
        r["api_error"], r["api_error_status"] = "server_error", 500
        self.assertEqual(classify([r], 1, False)["kind"], "api-error")

    def test_a_long_summary_that_mentions_limits_is_not_a_limit(self):
        text = "I added backoff on a 429 rate limit and handle the usage limit reached reply. " * 6
        self.assertEqual(self.kind([INIT, result(result=text)]), "finished")


class SummariseTest(unittest.TestCase):
    def test_cost_turns_and_tools(self):
        tool = {"type": "assistant", "message": {"content": [{"type": "tool_use", "name": "Edit"}, {"type": "tool_use", "name": "Bash"}]}}
        s = summarise([INIT, tool, result(usage={"input_tokens": 5})])
        self.assertEqual((s["cost_usd"], s["num_turns"], s["tool_calls"], s["claude_code"]), (0.4, 7, 2, "2.1.318"))


if __name__ == "__main__":
    unittest.main()
