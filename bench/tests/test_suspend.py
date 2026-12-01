"""A run the machine slept through (2026-11-13, h013's one "timeout": a 3-hour
Modern Standby inside the run; the wall cap counts awake time, so the kill
fired after 1,800 awake seconds, and 10 scored runs in 5 sweeps had slept
through a standby unrecorded). A run that spent 30 s or more suspended is
discarded as `suspend` and owed a replacement; Windows is asked not to sleep."""

import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from vgbench import awake, stream  # noqa: E402
import sweep  # noqa: E402


class Suspend(unittest.TestCase):
    def test_threshold(self):
        self.assertIsNone(stream.suspended(1000.0, 995.0))
        self.assertIsNone(stream.suspended(1000.0, 971.0))
        t = stream.suspended(12340.8, 1796.0)  # h013 hooks/1
        self.assertEqual(t["kind"], "suspend")
        self.assertTrue(t["truncated"])
        self.assertIn("10545", t["detail"])
        self.assertIn("suspend", stream.KINDS)

    def test_a_resumed_sweep_owes_a_replacement_for_a_suspend(self):
        sdir = Path(tempfile.mkdtemp())
        sched = [["t", "hooks", 0], ["t", "hooks", 1]]
        (sdir / "manifest.json").write_text(json.dumps({"sweep_id": "s", "schedule": sched, "config": {}, "executor": {"image_id": "img"}}))
        for i, kind in ((0, None), (1, "suspend")):
            d = sdir / "t" / "hooks" / str(i)
            d.mkdir(parents=True)
            tr = {"truncated": bool(kind), "kind": kind}
            (d / "record.json").write_text(json.dumps({"task": "t", "arm": "hooks", "index": i, "truncation": tr}))
        ex = mock.Mock()
        ex.describe.return_value = {"image_id": "img"}
        _, owed = sweep.resume_state(sdir, ex)
        self.assertEqual(owed, [("t", "hooks", 1 + sweep.REPLACEMENT)])

    def test_keep_awake_does_nothing_off_wsl(self):
        with mock.patch.object(awake, "under_wsl", return_value=False):
            with awake.KeepAwake() as k:
                self.assertFalse(k.held)
                self.assertIsNone(k.proc)


if __name__ == "__main__":
    unittest.main()
