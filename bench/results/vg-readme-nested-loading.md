# vg-readme Phase 1: which agents load a nested context file

2026-12-06. vg-readme Phase 1 writes one context file per architecture group,
in the folder the group governs. Before building it, we checked whether each
agent loads such a file.

## Claude Code: measured

Probe: `bench/nested_probe.py`. Image `vgbench:h013` (Claude Code 2.1.318),
Sonnet 5.5, run in the bench sandbox with no environment from a calling
session. A first attempt from this machine's own Claude Code session was
discarded: the child inherited the session's variables (for example
`CLAUDE_CODE_STARTER_READS_FOLDER_SETTINGS=0`) and loaded no context file at
all, not even the root one.

Each tree: a root file with the word ROOTALPHA, `pkg/<file>` with SUBBRAVO, and
the code in `pkg/sub/calc.py`, one folder below `pkg/`. Each tree was run three
ways, one run each. The model was asked which marker words were in its context.
It never opened a `.md` file, so it could know SUBBRAVO only from what the
harness loaded. The stream does not show the loaded text; the model's answer is
the evidence.

| Root file | Nested file | No tool | One Read of calc.py | One Write beside it |
|---|---|---|---|---|
| CLAUDE.md | CLAUDE.md | root only | **loaded** | **loaded** |
| CLAUDE.md | AGENTS.md | root only | not loaded | not loaded |
| AGENTS.md | AGENTS.md | root only | **loaded** | not loaded |
| none | CLAUDE.md | none | **loaded** | **loaded** |

- A nested CLAUDE.md loads when a file below its folder is read or written, as
  the docs say. The load walks up from the file: `calc.py` is one folder below
  the nested file.
- A nested AGENTS.md is never loaded when the root file is CLAUDE.md.
- Under a root AGENTS.md, a nested AGENTS.md loaded on Read, but not on Write.
  This is one run each, so the Write result may be noise.
- Every control saw only the root file. Nothing nested loads at session start.

## Codex and OpenCode: from their documentation only

Neither is installed here. Testing either needs an account, so this part is not
measured.

- **Codex** (`learn.chatgpt.com/docs/agent-configuration/agents-md`, no date):
  - "Starting at the project root (typically the Git root), Codex walks down to
    your current working directory." "Codex stops searching once it reaches your
    current directory."
  - The guide describes no loading of a file below the working directory during
    a session. A nested file reaches Codex only when Codex starts in that folder.
  - Names: `AGENTS.override.md`, `AGENTS.md`, then configured fallbacks.
    CLAUDE.md is not read by default.
  - Size: it "stops adding files once the combined size reaches the limit defined
    by `project_doc_max_bytes` (32 KiB by default)".
- **OpenCode** (`opencode.ai/docs/rules`, no version label):
  - "Reading a file or listing a directory loads any `AGENTS.md` files between
    that target and the workspace."
  - "In any directory without an `AGENTS.md`, OpenCode reads `CLAUDE.md`
    instead."
  - No size limit is stated.

## What follows for `readme sync`

1. **Rules go in the top-level file, never only in a nested one.** Codex started
   at the root reads no nested file, so a rule placed only in a nested file does
   not reach it.
2. **Nested files take the top-level file's name.** For Claude Code, nested
   CLAUDE.md is the reliable case. Nested AGENTS.md under a root CLAUDE.md is
   never loaded. OpenCode reads CLAUDE.md where no AGENTS.md exists, so one
   name per project serves both agents.
3. **The top-level cap is 32,768 bytes**, Codex's documented default. Past it,
   Codex stops reading, so text past the cap would be lost without notice.
   Claude Code's guidance is softer ("target under 200 lines"). Phase 0's stable
   facts are 2.7 KB on this repository and 14.6 KB on the field project, both
   well under the cap.
