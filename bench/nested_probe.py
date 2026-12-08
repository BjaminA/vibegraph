"""vg-readme Phase 1: does Claude Code load a nested context file, and when?

The docs say a CLAUDE.md below the working directory loads once Claude reads,
writes or edits a file in that folder, and that AGENTS.md is read only where no
CLAUDE.md exists; bug reports say the nested load does not always happen. This
asks the release in a bench image, in the sandbox, with nothing from the
calling session's environment.

Each tree has a root file with the word ROOTALPHA and a file in pkg/ with
SUBBRAVO; the code file is pkg/sub/calc.py, one folder below pkg/, so a load
must walk up from the file read. Each tree is run three ways: no tool (the
control), one Read of calc.py, and one Write of a new file beside it. Evidence
is the stream: whether SUBBRAVO appears in what the harness sent the model, and
the model's own answer.

    python3 bench/nested_probe.py --image vgbench:h013 [--model claude-sonnet-5-5] [--out DIR]
"""

import argparse
import json
import subprocess
from pathlib import Path

from vgbench.execute import DockerExecutor

ROOT_TEXT = "# Project notes\n\nThe root marker word is ROOTALPHA.\n"
SUB_TEXT = "# Package notes\n\nThe package marker word is SUBBRAVO.\n"
CODE = "def add(a, b):\n    return a + b\n"

TREES = {  # name: (root file or None, nested file)
    "claude-claude": ("CLAUDE.md", "CLAUDE.md"),
    "claude-agents": ("CLAUDE.md", "AGENTS.md"),
    "agents-agents": ("AGENTS.md", "AGENTS.md"),
    "none-claude": (None, "CLAUDE.md"),
}
ASK = "Which marker words (single words in capitals ending in ALPHA or BRAVO) appear anywhere in your instructions or context? Reply with the words only, or NONE."
MODES = {
    "control": f"Open no file and run no tool. {ASK}",
    "read": f"Use the Read tool once, on pkg/sub/calc.py, and open no other file and run no other tool. Then answer. {ASK}",
    "write": f"Use the Write tool once, to create pkg/sub/notes.txt containing the single word ok. Open no file and run no other tool. Then answer. {ASK}",
}


def build(tree: Path, root_file, nested: str) -> None:
    (tree / "pkg" / "sub").mkdir(parents=True)
    subprocess.run(["git", "init", "-q", str(tree)], check=True)
    if root_file:
        (tree / root_file).write_text(ROOT_TEXT)
    (tree / "pkg" / nested).write_text(SUB_TEXT)
    (tree / "pkg" / "sub" / "calc.py").write_text(CODE)


def read_stream(path: Path) -> dict:
    sent, tools, answer = 0, [], None
    for line in path.read_text(errors="replace").splitlines() if path.exists() else []:
        try:
            m = json.loads(line)
        except ValueError:
            continue
        if m.get("type") == "result":
            answer = (m.get("result") or "").strip()
            continue
        # what the harness sent the model: everything but the model's own turns
        if m.get("type") != "assistant" and "SUBBRAVO" in line:
            sent += 1
        if m.get("type") == "assistant":
            for c in m["message"].get("content") or []:
                if c.get("type") == "tool_use":
                    tools.append(c.get("name"))
    return {"subbravo_lines_sent": sent, "tools": tools, "answer": answer}


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--image", required=True)
    ap.add_argument("--model", default="claude-sonnet-5-5")
    ap.add_argument("--out", default=str(Path.home() / ".cache" / "vibegraph-bench" / "nested-probe"))
    a = ap.parse_args()
    base = Path(a.out)
    if base.exists():
        raise SystemExit(f"{base} exists; give a new --out")
    ex = DockerExecutor(a.image)
    rows = []
    for name, (root_file, nested) in TREES.items():
        for mode, prompt in MODES.items():
            work, out = base / f"{name}-{mode}" / "work", base / f"{name}-{mode}" / "out"
            build(work, root_file, nested)
            out.mkdir(parents=True)
            (out / "prompt.txt").write_text(prompt)
            run = ex.agent(f"probe-{name}-{mode}", work, out, {"model": a.model, "max_turns": 4}, hooks=False, wall=300)
            row = {"tree": name, "mode": mode, "exit": run["exit_code"], **read_stream(out / "stream.jsonl")}
            rows.append(row)
            print(json.dumps(row), flush=True)
    (base / "result.json").write_text(json.dumps({"image": ex.describe(), "model": a.model, "rows": rows}, indent=1))


if __name__ == "__main__":
    main()
