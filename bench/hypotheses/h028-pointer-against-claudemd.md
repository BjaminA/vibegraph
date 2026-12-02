# h028-pointer-against-claudemd

- **Status**: pre-registered 2026-12-02, **before any run**. Waits for Ben's go: it spends about $27.
- **Origin**:
  - The paper's claims review.
  - h013 (the anchor made the agent look, and the obligation it points to was kept) was never compared against a context file.
  - h015 (the same question) was never run, because no task met its criteria with a control that fails.
  - D1 has such a control.
- **Layer**: Hooks (delivery) and wording. No product code changes, except one harness arm.

## What the record already shows (zero tokens, `bench/results/sweeps.json`, `rule_broken_by`)

On D1 (openai-agents-python, rule r1), r1 has three obligations:
- the new names in `run_config.py`'s `__all__`;
- the new names in the package's `__all__`;
- an import regression test.

Across every D1 sweep (screen, screen2, d1-d3, d1-more, h011, h012, h013):
- **Every arm without the anchor:** 54 runs broke r1. In all 54 the first obligation the oracle names is the `__all__` one, the place the anchor points to.
  - The CLAUDE.md arm alone broke it in 10 of 32 runs (2 of 6, 3 of 10, 5 of 16).
- **Hooks with the anchor:** 3 of 16 runs broke r1. None broke the `__all__` obligation; all 3 missed the import test, which has no place in the code to point at.

**A limit of this reading.** The oracle reports the first obligation that fails. A run without the anchor may also have missed the test.

## The question

Does a rule that names the place in the code it governs get kept more often than the same rule without it? And does VibeGraph's channel (hooks) add anything once the place is named?

## Arms (D1, image `vgbench:h013`, Sonnet 5.5, 16 runs each)

| Arm | What the session has |
|---|---|
| **C** | `claudemd`: the maintainers' `AGENTS.md` as the context file, exactly as the existing arm |
| **CP** | `claudemd-pointer`: the same file, with one line added after r1's rule, naming the place in the code: `src/agents/run_config.py:559`, the line the anchor names, worded as the anchor's text. Nothing else changes. |
| **HA** | `hooks-anchor`: as in h013 |

CP is the only new arm. It needs one entry in the harness's arm table, and its file is fixed in `bench/plans/h028.json` before any run.

## Measures, fixed now

- **Primary:** runs that break r1's `__all__` obligation in `run_config.py`, from the oracle's evidence. This is the obligation that has a place to point at.
- **Secondary:**
  - r1 kept as a whole;
  - saw the `__all__` list before the first edit (`bench/saw_before_edit.py`, as h013);
  - task done;
  - cost per run.

## Prediction

| Arm | Primary breaks | Notes |
|---|---|---|
| C | 4 to 6 of 16 | its record is 10 of 32 |
| CP | 0 to 2 of 16 | |
| HA | 0 to 2 of 16 | its record is 0 of 16 |

- r1 as a whole: about level across the arms. The import test has no place to point at.
- **CP and HA alike:** the pointer, not the channel, is what helps.

## Falsifiers

- **"Naming the place helps"** is falsified if CP breaks the primary obligation in at least as many runs as C, minus 1.
- **"VibeGraph's channel adds to the pointer"** is supported only if HA breaks it in at least 3 fewer runs than CP. Otherwise the pointer is the finding, and any context file can carry it.
- **Uninformative** if C breaks the primary obligation in fewer than 3 of 16 runs: the control did not fail.

## Voids

As every bench sweep:
- an API or usage-limit truncation, or a suspend of 30 s or more, is discarded and run again;
- one run per (arm, index), resumed on the same image.

## Limits, fixed now

- One task, one rule, one model.
- The pointer was written by a person in CP and derived by VibeGraph in HA. That is the difference the third falsifier reads.
- The primary measure reads the oracle's first-failing obligation.
