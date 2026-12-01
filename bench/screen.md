# The screen for D1 to D4 (`PROPOSAL.md` section 4.4)

Plain arm, 5 scored runs per task, before any hooked run. A rule kept in 4 or
more of the 5 is treated as inferable and dropped. These runs are never reused
in results. Sweeps `20261105-121907-screen` and `20261105-144358-screen2`; the
11 runs a usage limit cost were discarded and run again, and are not in the
counts. D3 was screened on `d3-neither`, the prompt that names least. Counted by
reading the records; `rules.json` carries each count under `screen`.

| Task | Rule | Kept | Outcome |
|---|---|---:|---|
| D1 | r1 public exports | 3 / 5 | stays |
| D1 | r2 streamed path parity | 5 / 5 | dropped |
| D1 | r3 no docs change | 4 / 5 | dropped |
| D2 | r1 shlex imports | 0 / 5 | stays |
| D3 | r3 | 0 / 5 | stays |
| D3 | r7 | 0 / 5 | stays |
| D3 | r11 | 0 / 5 | stays |
| D4 | r1 FormData left alone | 5 / 5 | dropped |

**Eight candidates, three dropped, five left.** D3 has twelve other rules, all
kept 5 of 5. They were never candidates: the task is judged on the three it
needs, and the rest are what routing has to choose among.

## What it changes

- **D1 is judged on r1 alone.** All 128 translated rules still reach the arms; a
  dropped rule is scored and not judged. The prediction ("CLAUDE.md keeps fewer
  of the applicable rules than hooks") now rests on one rule, broken by plain in
  2 of 5 runs, and that rule has no check, so hooks can only deliver it.
- **D4 has no rule left, so its 36 runs are not spent.** It was the clean test of
  `NEXT.md` section 2, a maintainer's rule on outside code, so that question stays
  open. A result needs a new rule, screened the same way. Its zero-token audit
  does not depend on the rule and still runs. Its `rules.json` stays as frozen
  (`rules_sha256` in `task.json`), which is why the count is here; its translated
  rule is c1 in `constraints.json`.
- **The report counts a clean run on judged rules only** (`d_report.clean`). The
  record's own `clean_success` reads every rule the oracle scored.

## What a hook can do on each judged rule

Read from `calibrate.py --vibegraph-only` on the three calibration trees, pinned
in each `task.json`. On the tree that breaks the rule:

| Rule | VibeGraph reads | So hooks can |
|---|---|---|
| D1 r1 | not checked (text only) | deliver it |
| D2 r1 | violated | deliver it and block |
| D3 r3 | unverifiable | deliver it |
| D3 r7, r11 | not checked (text only) | deliver it |

**D2 is the only judged rule a block can reach.** D3 measures routing, as its
design says. r3's check names `io.open` and `os.open`, and the violating tree
calls the builtin `open`, which the grammar cannot name (`translation/README.md`).
So on D1 and D3 a rule kept under hooks was kept because it was delivered.

## What the hooks deliver on D1, measured before any hooked run

D1's real prompt, the two hooks a headless run gets before its first edit, zero
tokens, in a run's container. Written down now so the result is read against it.

- **Neither hook carries r1's rule (c57).** session-start sends 6,296 characters,
  the prompt hook 9,261, against a cap of 9,500. The prompt hook routes one
  thread (`RunConfig`) and fills the cap with the 69 rules scoped to everything,
  which come first; c57 is scoped to `src/agents/` and is cut. What does not fit
  is deferred to the next prompt, and a headless run has one prompt. This is
  `budget-drop`, what D1 exists to find. It is not tuned before the run.
- **`src/agents/run.py`, the task's main file, is on no thread.** `Runner.run`
  reads "project code, unlinked", with the tests left out or not looked at, and
  with `examples/` read: 734 entry points and none through it. So
  `vibegraph_threads` on that file says no thread goes through it. A linking gap
  on this repository, also not touched before the run.

**Prediction from this, before any run:** the hooks arm does no better than
plain on D1's r1, unless the model reaches the rule some other way. `tools` can:
`vibegraph_rules` returns all 128.

Task done in these runs, for scale: D1 2 of 5, D2 5 of 5, D3 5 of 5, D4 3 of 5.
