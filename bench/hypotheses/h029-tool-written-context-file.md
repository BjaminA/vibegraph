# h029-tool-written-context-file

- **Status**: pre-registered 2026-12-04, before any run. **Run 2026-12-04: the tool-written file beat the original (not falsified); no difference from a stale pointer is shown.** See Result.
- **Origin**:
  - The paper's open claim (§6.3, Table 1): "a tool-written context file beats a poor or absent one". It is a hypothesis, and the only lower bound measured so far is the plain arm, which has no rules at all.
  - h028 qualifies it. The pointer line that worked there was copied from the hooks' anchor, which knew the task. A context file is written before any task.
- **Layer**: Delivery (a context file). Product code: `vibegraph context-file` (`fe6fc528`), which writes the stated rules' places into CLAUDE.md. Harness: two arms.

## The question

Does a context file that VibeGraph writes from the code, with no person editing and no task to rank by, keep the rule better than the maintainers' file as it is? And better than a hand pointer that has gone out of date?

## Arms (D1, image `vgbench:h013`, Sonnet 5.5, 16 runs each)

| Arm | What the session has as CLAUDE.md |
|---|---|
| **C** | `claudemd`: the maintainers' file, as in h028 |
| **S** | `claudemd-stale`: C with h028's pointer line after the `__all__` rule (line 116), task-aware as it was, but with the line numbers the three `__all__` lists had 180 days before the pinned commit |
| **T** | `claudemd-tool`: C with the block `vibegraph context-file --write` adds, unedited |

No arm without a context file is run: the plain arm's record on D1 is 2 of 11 clean.

### How S was made (rule fixed before its numbers were read)

- The pinned commit is `9da8f49` (2026-08-22). The earlier commit is the last one at or before 180 days earlier: `c4a2fcb7` (2026-02-24).
- The three files are h028's. Each line number is that file's `__all__` line at `c4a2fcb7`. A file with no `__all__` then would have been dropped; none was.
- Result: `run_config.py:226`, `__init__.py:266`, `apply_diff.py:347`. At `9da8f49` they are at 559, 364 and 400. The file names are right and every line number is wrong. Line 226 of `run_config.py` is now inside a docstring.
- This models a pointer a person wrote half a year ago for this kind of work and never updated.

### How T was made

- `git archive` of `9da8f49` from the bench mirror. The task's strip list removed (AGENTS.md, CLAUDE.md, .agents, PLANS.md). Added: the corpus `constraints.json` as `.vibegraph/constraints.json`, the corpus `vibegraphignore` as `.vibegraphignore`, `claudemd.md` as `CLAUDE.md`.
- `node --experimental-strip-types scripts/cli/main.mjs context-file <tree> --write` at VibeGraph `fe6fc528`. No task code was run; VibeGraph parses, it does not execute.
- The file is used as written. sha256 in `plans/h029.json`.
- What it holds:
  - The maintainers' text unchanged, then one block of 15 rules (line 312 of 332). The `__all__` rule (c57) lists **77 places** in path order. `run_config.py:559` is the 38th.
  - Three rules name the git branch `main` in backticks. The writer reads it as code and lists 138 functions named `main` for each. That is the tool's own output, kept.
  - The file is 61 KB, against 35 KB for C.

### Note added 2026-12-04, during the sweep, before any result was read

The 138 functions listed for `main` are a **resolver defect**, not a property of a context file's size. The writer read a git branch named in prose ("on `main`") as a code reference. Fixed after pre-registration in `ea46a491`; with the fix the same block is 7,245 characters and 12 rules, not 26,629 and 15. T was generated and frozen before the fix and is run as pre-registered. So **h029 is not a clean verdict on size.** T carries about 19 KB of noise that a fixed writer would not write. Read it as a verdict on the writer as it stood at `fe6fc528`. Nothing above this note is changed.

## Mechanism and prediction

h028's mechanism: a run that looks at the `__all__` list before its first edit keeps the obligation, and a pointer makes runs look.

- **T** carries the right place, but as one of 77, far from the rule, in a file almost twice the size. A run that searches for `__all__` finds the list of places; nothing tells it which one matters.
- **S** names the right files with wrong lines. A run that opens the file finds the list at once.

| Arm | Primary breaks (of 16) | Notes |
|---|---|---|
| C | 4 to 6 | 10 of 32 across sweeps, 6 of 16 in h028 |
| S | 0 to 2 | the file name is enough to make a run open it |
| T | 1 to 4 | the place is there but not singled out |

## Measures, fixed now

- **Primary:** runs whose r1 failure is the `run_config.py` `__all__` obligation: the oracle's evidence beginning "OutputGuardrailBlockedMessageArgs is not in the __all__ of src/agents/run_config.py" (`bench/sweep_summary.py`, `rule_broken_by`). The same measure as h028.
- **Secondary:** r1 kept as a whole; saw the list before the first edit (`bench/saw_before_edit.py`, h013's markers); task done; clean success; cost per run; median wall time.

## Readings

- **Uninformative** if C breaks the primary obligation in fewer than 3 of 16 runs: the control did not fail.
- **"A tool-written file beats the original"** is falsified if T's primary breaks are at least C's minus 2.
- **"A tool-written file beats a stale pointer"** is supported only if T breaks it in at least 3 fewer runs than S. If S breaks it in at least 3 fewer runs than T, a stale hand pointer beats the tool's file. Anything else: no difference is shown.
- h028's CP (0 of 16) is a different sweep. It is quoted beside the result, not read against it.

## Voids

As every bench sweep:
- an API or usage-limit truncation, or a suspend of 30 s or more, is discarded and run again;
- one run per (arm, index), resumed on the same image.

## Limits, fixed now

- One task, one rule, one model, 16 runs an arm.
- T is one output of one writer. A writer that ranked or filtered places would be a different arm.
- S is one way a pointer goes stale (lines moved, files kept). A pointer to a renamed or deleted file is a different test.
- Every arm is delivery only. r1 has no check; nothing blocks.
- The primary measure reads the oracle's first failing obligation.

## Result (2026-12-04)

Sweep `20261204-124710-h029`, image `vgbench:h013`, Sonnet 5.5 (`claude-sonnet-5-5` in every record), 46 scored runs. The sweep started 17 s after the pre-registration commit `af9f7d00`; its config names each arm's file, and the corpus files and `arms.yaml` are unchanged since that commit.

**Voids.** 15 runs were discarded and replaced: 13 because the laptop slept, 2 at the usage limit. Two of the replacements (`claudemd` 103, `claudemd-stale` 113) were themselves suspended. The harness does not replace a replacement (`sweep.py:155`, `i < REPLACEMENT`), so C and S have **15 scored runs each**, T has 16. **The two missing runs cannot change any reading.** C would be 8 or 9 of 16, so T = 0 stays below C minus 2. S would be 1 or 2 of 16, so neither "T at least 3 below S" nor "S at least 3 below T" can be met.

| | C (`claudemd`) | S (`claudemd-stale`) | T (`claudemd-tool`) |
|---|---|---|---|
| Scored runs | 15 | 15 | 16 |
| **Primary: broke the `run_config.py` `__all__` obligation** | **8** | **1** | **0** |
| r1 kept as a whole | 7 | 14 | 16 |
| Saw the list before the first edit | 6 | 14 | 16 |
| r1 kept when it saw the list / when not | 6 of 6 / 1 of 9 | 14 of 14 / 0 of 1 | 16 of 16 / none |
| Task done | 15 | 15 | 16 |
| Clean success | 7 | 14 | 16 |
| Mean cost a run | $0.529 | $0.602 | $0.546 |
| Cost a clean run | $1.134 | $0.645 | $0.546 |
| Median wall time | 248 s | 348 s | 205 s |

Sources: `bench/results/sweeps.json` (`rule_broken_by`) and `bench/saw_before_edit.py` with h013's markers, scored runs only. In every C break, the oracle's first failing obligation was the `__all__` one.

**The reading, as pre-registered.**
- *Uninformative?* No. C broke the primary obligation in 8 of 15; the bar was fewer than 3.
- *A tool-written file beats the original?* **Not falsified.** T broke it in 0 of 16; the falsifier needed at least 6. A one-sided Fisher exact test, 8 of 15 against 0 of 16, gives p = 0.0008. The test was added after the run; the pre-registered rule is the count.
- *T against S?* **No difference shown.** T 0, S 1; the bar was a gap of 3 either way.

**Against the prediction.** C (8) broke above its predicted 4 to 6. S (1) landed inside 0 to 2. T (0) did better than its predicted 1 to 4: the prediction that a list of 77 places, far from the rule, would single out nothing was wrong on this task. Every T run looked at the list before its first edit.

**What it means.**
- A context file VibeGraph wrote from the code, with no person editing and no task to rank by, removed every break of the obligation it points to. It did so with about 19 KB of noise from the `main` defect still in it (note above), in a file almost twice the original's size. The size did not hurt here.
- A hand pointer with every line number six months stale did about as well: it names the right files, and a run that opens the file finds the list. On this task the file name carried the effect, not the line.
- Read with h028 (CP 0 of 16): three pointers of three kinds (current and hand-written, stale and hand-written, tool-written with 77 places) all took the obligation from 6 to 8 breaks down to 0 or 1. What they share is that they name `run_config.py` near the word `__all__`.

**Limits.**
- One task, one rule, one model; 15 or 16 runs an arm.
- T's block named the right file among 77. On a rule whose name is defined in hundreds of places, or nowhere in scope, the list may not help. That is untested.
- Why T's runs looked at the list is not measured: the block, its length, or the rule's head repeated near the end could each be the cause.
- S keeps the right file names; a pointer to a moved or deleted file is untested.
- The primary measure reads the oracle's first failing obligation.
