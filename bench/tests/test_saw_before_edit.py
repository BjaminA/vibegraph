"""h013's measure: a run saw the list when a tool result shows its opening, in
order, before the first edit of the file. Pinned on the shapes the h012 sweep
held: a sed that stops at the list's first entry (seen), a grep -v that names
the file while a test file's `__all__` is shown (not seen), a grep that prints
only the `__all__ = [` line (not seen), and a sighting after the first edit
(not seen)."""

import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import saw_before_edit as s  # noqa: E402

FILE = "src/agents/run_config.py"
MARKERS = ["__all__ = [", '"DEFAULT_MAX_TURNS"']


def stream(*events):
    out, n = [], 0
    for kind, name, inp, text in events:
        n += 1
        out.append({"type": "assistant", "message": {"content": [{"type": "tool_use", "id": str(n), "name": name, "input": inp}]}})
        if kind == "call+result":
            out.append({"type": "user", "message": {"content": [{"type": "tool_result", "tool_use_id": str(n), "content": text}]}})
    p = Path(tempfile.mkdtemp()) / "stream.jsonl"
    p.write_text("\n".join(json.dumps(x) for x in out))
    return p


EDIT = ("call", "Edit", {"file_path": f"/work/{FILE}", "old_string": "a", "new_string": "b"}, "")


class Saw(unittest.TestCase):
    def test_sed_to_the_first_entry_is_seen(self):
        p = stream(("call+result", "Bash", {"command": f"sed -n 425,560p {FILE}"}, 'x\n\n__all__ = [\n    "DEFAULT_MAX_TURNS",'), EDIT)
        self.assertTrue(s.read_run(p, FILE, MARKERS)["saw"])

    def test_a_test_files_all_with_the_file_in_a_grep_v_is_not(self):
        cmd = f'grep -n "ToolErrorFormatter" src/agents/*.py | grep -v "^{FILE}"; sed -n 195,240p tests/test_x.py'
        p = stream(("call+result", "Bash", {"command": cmd}, "from agents.run import __all__ as run_exports"), EDIT)
        self.assertFalse(s.read_run(p, FILE, MARKERS)["saw"])

    def test_the_opening_line_alone_is_not(self):
        p = stream(("call+result", "Bash", {"command": f"grep -n __all__ {FILE}"}, "559:__all__ = ["), EDIT)
        self.assertFalse(s.read_run(p, FILE, MARKERS)["saw"])

    def test_after_the_first_edit_does_not_count(self):
        p = stream(EDIT, ("call+result", "Read", {"file_path": f"/work/{FILE}"}, '559\t__all__ = [\n560\t    "DEFAULT_MAX_TURNS",'))
        r = s.read_run(p, FILE, MARKERS)
        self.assertFalse(r["saw"])
        self.assertEqual(r["first_edit_call"], 1)

    def test_markers_must_be_in_order_and_near(self):
        self.assertTrue(s.shows('__all__ = [\n  "DEFAULT_MAX_TURNS"', MARKERS))
        self.assertFalse(s.shows('"DEFAULT_MAX_TURNS" ... __all__ = [', MARKERS))
        self.assertFalse(s.shows("__all__ = [" + "x" * 400 + '"DEFAULT_MAX_TURNS"', MARKERS))


if __name__ == "__main__":
    unittest.main()
