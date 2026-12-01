"""VibeGraph's verdict per rule: only what the run introduced counts."""

import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from vgbench.vg_verdict import per_rule  # noqa: E402

RULES = [{"id": "r1", "constraint": "c1"}, {"id": "r2", "constraint": None}]


def report(*rows):
    return {"results": [{"id": "c1", "rule": "import-only", **r} for r in rows]}


class PerRuleTest(unittest.TestCase):
    def test_a_violation_the_parent_already_had_is_not_the_runs(self):
        parent = report({"verdict": "violated", "offenders": ["a.py:module/x.import"]})
        same = per_rule(RULES, parent, parent)
        self.assertEqual(same["r1"]["verdict"], "pass")
        more = per_rule(RULES, parent, report({"verdict": "violated", "offenders": ["a.py:module/x.import", "b.py:module/y.import"]}))
        self.assertEqual((more["r1"]["verdict"], more["r1"]["new_offenders"]), ("violated", ["b.py:module/y.import"]))

    def test_unverifiable_is_never_a_pass_and_says_when_the_run_did_not_cause_it(self):
        ok = report({"verdict": "pass", "offenders": []})
        made = per_rule(RULES, ok, report({"verdict": "unverifiable", "reason": "computed name"}))["r1"]
        self.assertEqual((made["verdict"], made["reason"]), ("unverifiable", "computed name"))
        unv = report({"verdict": "unverifiable", "reason": "nobody calls it"})
        inherited = per_rule(RULES, unv, unv)["r1"]
        self.assertEqual(inherited["verdict"], "unverifiable", "a check that could not tell did not pass")
        self.assertTrue(inherited["reason"].startswith("already so on the parent"), "and the run is not blamed for it")

    def test_a_rule_with_no_translation_and_a_missing_report_say_so(self):
        out = per_rule(RULES, None, None)
        self.assertEqual((out["r1"]["verdict"], out["r2"]["verdict"]), ("no-output", "not-expressible"))


if __name__ == "__main__":
    unittest.main()
