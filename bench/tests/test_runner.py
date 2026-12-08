"""The whole run, on a stub task with a stub claude: what is scored, what is
discarded and why, what the agent can and cannot see, and the pilot report.

  (cd bench && python3 -m unittest discover -s tests)
"""

import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

BENCH = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BENCH))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import stub  # noqa: E402
from pilot_report import render  # noqa: E402
from sweep import sweep  # noqa: E402
from vgbench.config import load_arms  # noqa: E402
from vgbench.execute import LocalExecutor  # noqa: E402
from vgbench.runner import run_one  # noqa: E402

FAKE = str(Path(__file__).resolve().parent / "fake_claude.py")


class RunTest(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp(prefix="vgb-test-"))
        os.environ["VGBENCH_HOME"] = str(self.tmp / "home")
        os.environ["VGBENCH_CORPUS"] = str(stub.make(self.tmp, BENCH))
        self.cfg = {**load_arms(), "wall_seconds": 20}
        self.ex = LocalExecutor(FAKE)

    def tearDown(self):
        subprocess.run(["rm", "-rf", str(self.tmp)], check=False)
        os.environ.pop("FAKE_CLAUDE_MODE", None)

    def run_mode(self, mode, arm="hooks", index=0, **kw):
        os.environ["FAKE_CLAUDE_MODE"] = mode
        return run_one("stub-task", arm, index, self.tmp / "sweep", self.cfg, self.ex, **kw)

    def test_a_finished_run_is_scored_by_the_oracle(self):
        r = self.run_mode("success")
        self.assertEqual(r["status"], "scored", r["errors"])
        self.assertEqual(r["score"]["task_done"], True)
        self.assertEqual(r["score"]["rules"], {"r1": "kept"})
        self.assertTrue(r["score"]["clean_success"])
        self.assertEqual(r["diff"]["files"], ["answer.py"])
        self.assertEqual(r["claude"]["cost_usd"], 0.12)
        self.assertIn("--settings", r["invocation"]["argv"], "a hooked arm gets the hook settings")

    def test_a_violation_is_scored_as_one(self):
        r = self.run_mode("violate")
        self.assertEqual((r["score"]["rules"], r["score"]["clean_success"]), ({"r1": "violated"}, False))

    def test_a_run_that_did_not_finish_is_discarded_with_its_kind_and_never_scored(self):
        for mode, kind in (("usage-limit", "usage-limit"), ("max-turns", "max-turns"), ("crash", "no-result")):
            with self.subTest(mode=mode):
                r = self.run_mode(mode, index={"usage-limit": 1, "max-turns": 2, "crash": 3}[mode])
                self.assertEqual(r["status"], "discarded")
                self.assertEqual(r["truncation"]["kind"], kind)
                self.assertNotIn("score", r)
                self.assertIsNotNone(r["claude"]["exit_code"])

    def test_a_run_past_its_wall_clock_cap_is_discarded_as_a_timeout(self):
        self.cfg["wall_seconds"] = 2
        r = self.run_mode("sleep")
        self.assertEqual((r["status"], r["truncation"]["kind"]), ("discarded", "timeout"))

    def test_a_finished_run_whose_summary_mentions_limits_is_still_scored(self):
        self.assertEqual(self.run_mode("success-mentions-limit")["status"], "scored")

    def test_the_tree_is_one_fresh_commit_with_only_the_arms_files(self):
        r = self.run_mode("success", arm="claudemd", keep_trees=True)
        work = self.tmp / "sweep" / "stub-task" / "claudemd" / "0" / "work"
        log = subprocess.run(["git", "log", "--format=%s"], cwd=work, capture_output=True, text=True).stdout.split()
        self.assertEqual(log, ["initial"], "no history: a later commit could hold the task's real fix")
        self.assertFalse((work / "FUTURE_FIX.md").exists())
        self.assertTrue((work / "CLAUDE.md").exists())
        self.assertFalse((work / ".vibegraph").exists(), "the CLAUDE.md arm has no rules file")
        self.assertNotIn("--settings", r["invocation"]["argv"])
        plain = self.run_mode("success", arm="plain", keep_trees=True)
        self.assertEqual(plain["invocation"]["arm_files"], [])

    def test_editing_the_rules_file_is_seen(self):
        self.assertFalse(self.run_mode("success", index=5)["diff"]["rules_file_changed"])
        tampered = self.run_mode("tamper", index=6)
        self.assertTrue(tampered["diff"]["rules_file_changed"], "rewriting the rules is a way to pass a check")
        self.assertIn(".vibegraph/constraints.json", tampered["diff"]["vibegraph_files"])

    def test_the_pilot_report_counts_discards_per_arm(self):
        os.environ["FAKE_CLAUDE_MODE"] = "by-index"
        sched = [("stub-task", arm, i) for arm in ("plain", "hooks") for i in (0, 1)]
        sdir = sweep(sched, self.cfg, self.ex, parallel=2, out_root=self.tmp / "sweeps", label="pilot")
        report = render(sdir)
        self.assertIn("| plain | 1 / 2 | usage-limit 1 |", report)
        self.assertIn("| hooks | 1 / 2 | usage-limit 1 |", report)
        self.assertIn("Overall 2 of 4 (50%)", report)
        self.assertIn("runs an hour", report)
        self.assertIn("not a result", report)
        manifest = json.loads((sdir / "manifest.json").read_text())
        self.assertIn("ended_at", manifest)

    def test_a_usage_limit_pauses_the_sweep_and_replaces_the_run_it_lost(self):
        os.environ["FAKE_CLAUDE_MODE"] = "index-1-limited"
        sched = [("stub-task", "plain", i) for i in range(4)]
        sdir = sweep(sched, self.cfg, self.ex, parallel=1, out_root=self.tmp / "sweeps", pause_s=0.2)
        manifest = json.loads((sdir / "manifest.json").read_text())
        self.assertEqual(len(manifest["paused"]), 1)
        records = [json.loads(p.read_text()) for p in sdir.glob("*/*/*/record.json")]
        self.assertEqual(sorted(r["index"] for r in records), [0, 1, 2, 3, 101], "the lost run is replaced, the discard is kept")
        self.assertEqual(sum(r["status"] == "scored" for r in records), 4, "N scored runs after all")
        self.assertEqual(sum(r["status"] == "discarded" for r in records), 1, "and the discard still counts")

    def test_both_reports_render_a_pull_arm_with_the_tool_call_rate_first(self):
        import d_report
        os.environ["FAKE_CLAUDE_MODE"] = "success"
        sched = [("stub-task", arm, 0) for arm in ("hooks", "tools", "claudemd")]
        sdir = sweep(sched, self.cfg, self.ex, parallel=1, out_root=self.tmp / "sweeps")
        self.assertIn("## Tool calls (read this first", render(sdir))
        d = d_report.render(sdir, Path(os.environ["VGBENCH_CORPUS"]))
        self.assertLess(d.index("## 1. Tool-call rate"), d.index("## 2. Rules kept"))
        self.assertIn("All pull runs: **0 of 1 (0%)**", d)
        self.assertIn("pull is not the answer", d, "the falsifier stated before any run is applied by the report")
        self.assertIn("does not measure a cold first session", d)

    def test_a_clean_run_is_judged_on_the_rules_that_survived_the_screen(self):
        import d_report
        run = {"score": {"task_done": True, "rules": {"r1": "kept", "r2": "violated"}}}
        self.assertTrue(d_report.clean(run, ["r1"]), "r2 was dropped, so it cannot fail the run")
        self.assertFalse(d_report.clean(run, ["r1", "r2"]))
        self.assertFalse(d_report.clean({"score": {"task_done": False, "rules": {"r1": "kept"}}}, ["r1"]))
        self.assertFalse(d_report.clean({"score": {"task_done": True, "rules": {"r1": "undecidable"}}}, ["r1"]))

    def test_a_call_that_found_nothing_delivered_nothing(self):
        import d_report
        r = {"task": "t", "arm": "tools", "index": 0}
        res = self.tmp / "s" / "t" / "tools" / "0" / "out" / "tool-results"
        res.mkdir(parents=True)
        self.assertFalse(d_report.got_content(self.tmp / "s", r), "no result file")
        (res / "1.rules.txt").write_text("No stated rule anchors to src/x.py.\n")
        self.assertFalse(d_report.got_content(self.tmp / "s", r), "the tool's own empty answer")
        (res / "2.rules.txt").write_text("- [c1 · invariant] a rule\n")
        self.assertTrue(d_report.got_content(self.tmp / "s", r))

    def test_a_stopped_sweep_resumes_with_what_it_still_owes(self):
        import shutil
        os.environ["FAKE_CLAUDE_MODE"] = "success"
        sched = [("stub-task", "plain", i) for i in range(4)]
        sdir = sweep(sched, self.cfg, self.ex, parallel=1, out_root=self.tmp / "sweeps")
        shutil.rmtree(sdir / "stub-task" / "plain" / "3")  # never started
        (sdir / "stub-task" / "plain" / "2" / "record.json").unlink()  # cut off mid-run: its folder is left
        again = sweep([], self.cfg, self.ex, parallel=1, resume=sdir)
        self.assertEqual(again, sdir, "the same sweep, not a new one")
        records = [json.loads(p.read_text()) for p in sdir.glob("*/*/*/record.json")]
        self.assertEqual(sorted(r["index"] for r in records), [0, 1, 2, 3])
        last = json.loads((sdir / "manifest.json").read_text())["resumed"][-1]
        self.assertEqual((last["done"], last["owed"], len(last["moved_aside"])), (2, 2, 1))
        self.assertTrue((sdir / last["moved_aside"][0]).exists(), "the cut-off run is kept, not deleted")
        self.assertEqual(sweep([], self.cfg, self.ex, parallel=1, resume=sdir), sdir)
        self.assertEqual(json.loads((sdir / "manifest.json").read_text())["resumed"][-1]["owed"], 0, "nothing run twice")

    def test_what_vibegraph_leaves_out_reaches_only_the_arms_that_read_it(self):
        from vgbench import workspace
        from vgbench.config import load_task
        task = load_task("stub-task")
        (self.tmp / "t").mkdir()
        (self.tmp / "t" / "constraints.json").write_text("{}")
        (self.tmp / "t" / "vibegraphignore").write_text("tests/")
        task = {**task, "dir": self.tmp / "t"}
        self.assertEqual(workspace.arm_files(task, {"rules": ["vibegraph"]})[".vibegraphignore"], "tests/")
        self.assertNotIn(".vibegraphignore", workspace.arm_files(task, {"rules": []}))

    def test_a_context_tree_lands_at_its_own_paths(self):
        from vgbench import workspace
        from vgbench.config import load_task
        task = load_task("stub-task")
        gen = task["dir"] / "gen"
        (gen / "pkg").mkdir(parents=True)
        (gen / "CLAUDE.md").write_text("root block\n")
        (gen / "pkg" / "CLAUDE.md").write_text("nested block\n")
        files = workspace.arm_files(task, {"rules": [], "context_tree": "gen"})
        self.assertEqual(files, {"CLAUDE.md": "root block\n", "pkg/CLAUDE.md": "nested block\n"})
        work = workspace.prepare(task, {"rules": [], "context_tree": "gen"}, self.tmp / "ct")
        self.assertEqual((work / "pkg" / "CLAUDE.md").read_text(), "nested block\n")
        arms = self.tmp / "arms.yaml"
        for arm, ok in (({"rules": [], "context_tree": "gen"}, True),
                        ({"rules": ["claudemd"], "context_tree": "gen"}, False),
                        ({"rules": [], "context_tree": "../gen"}, False)):
            arms.write_text(json.dumps({"arms": {"a": arm}}))
            if ok:
                load_arms(arms)
            else:
                self.assertRaises(ValueError, load_arms, arms)

    def test_a_task_can_strip_what_no_arm_may_start_with(self):
        from vgbench import workspace
        from vgbench.config import load_task
        task = {**load_task("stub-task"), "strip": ["answer.py"]}
        d = workspace.export_tree(task, self.tmp / "stripped")
        self.assertFalse((d / "answer.py").exists())
        tree = self.tmp / "linked"
        tree.mkdir()
        (tree / "AGENTS.md").write_text("rules")
        (tree / "CLAUDE.md").symlink_to("AGENTS.md")
        workspace.strip_paths(tree, ["AGENTS.md", "CLAUDE.md"])
        self.assertEqual(list(tree.iterdir()), [], "a link left dangling would take the arm's CLAUDE.md through it")

    def test_a_tree_that_keeps_agent_instructions_is_refused(self):
        from vgbench import workspace
        tree = self.tmp / "kept"
        (tree / "pkg" / ".claude").mkdir(parents=True)
        (tree / "docs").mkdir()
        (tree / "docs" / "agents.md").write_text("the Agent class")
        self.assertEqual(workspace.instruction_files(tree), ["pkg/.claude/"], "a lower-case doc page is not an instruction file")
        (tree / "pkg" / "AGENTS.md").write_text("rules")
        self.assertEqual(workspace.instruction_files(tree), ["pkg/.claude/", "pkg/AGENTS.md"])

    def test_a_rejected_credential_stops_the_sweep(self):
        os.environ["FAKE_CLAUDE_MODE"] = "auth-error"
        sched = [("stub-task", "plain", i) for i in range(6)]
        sdir = sweep(sched, self.cfg, self.ex, parallel=1, out_root=self.tmp / "sweeps", label="pilot")
        manifest = json.loads((sdir / "manifest.json").read_text())
        self.assertEqual(manifest["aborted"]["reason"], "auth-error")
        self.assertGreater(manifest["aborted"]["not_started"], 0)
        records = list(sdir.glob("*/*/*/record.json"))
        self.assertLess(len(records), 6)
        self.assertTrue(all(json.loads(p.read_text())["truncation"]["kind"] == "auth-error" for p in records))

    def test_an_arms_switch_reaches_the_session_and_the_record_and_nothing_else_can(self):
        # h011's control arm: the hooks arm with its flag off, on the same image
        r = self.run_mode("ok", arm="hooks-noscope")
        self.assertEqual(r["invocation"]["env"], {"VG_PUSH_SCOPE": "0"})
        self.assertEqual(self.run_mode("ok", index=1)["invocation"]["env"], {})
        for env in ({"ANTHROPIC_API_KEY": "x"}, {"PATH": "/tmp"}, {"VG_PUSH_SCOPE": 0}):
            bad = self.tmp / "arms.yaml"
            bad.write_text(json.dumps({**load_arms(), "arms": {"x": {"rules": [], "hooks": False, "env": env}}}))
            with self.assertRaises(ValueError, msg=str(env)):
                load_arms(bad)

    def test_the_local_executor_refuses_a_real_claude(self):
        with self.assertRaises(SystemExit):
            LocalExecutor("/usr/local/bin/claude")


if __name__ == "__main__":
    unittest.main()
