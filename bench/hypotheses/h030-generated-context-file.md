# h030-generated-context-file

- **Status**: pre-registered 2026-12-06, before any code for vg-readme Phases 1 to 4 and before any run. Supersedes h027's design; h027 stays in the record, marked not run. **Run 2026-12-07, with no cap by Ben's decision: on D1 the pre-registered reading is uninformative (the maintainers' file had 2 clean of 16); read descriptively, the generated file kept the rules in 13 of 14 runs. D3 tied, 16 of 16. B reached the threshold of 6. A second M batch, decided after the result, had 5 clean of 16, so (a) applied to it reads "G beats M" (13 of 14 against 5 of 16).** See Result.
- **Origin**:
  - vg-readme Phase 5: "a VibeGraph-generated context file against the maintainer-written one, same arms and tasks as the existing claudemd arm, on D1 and D3. Falsifier: generated falls below human-written by 3 or more of 16 on D1. A tie is the good outcome."
  - Ben, 2026-12-04: run reading (a) as a new id; add (b), code only with no rules, as one extra arm of 16 runs. "If (b) matches no file, the derived content is decoration and the block shrinks to the rules."
  - h029: the maintainers' file plus VibeGraph's block beat the file alone on D1 (8 of 15 against 0 of 16). h029 kept the maintainers' prose. h030 asks whether VibeGraph's rendering can replace it.
- **Layer**: Delivery (a context file). Product code: `vibegraph readme sync` (vg-readme Phase 1, not built yet). Harness: two arm variants that install a tree of context files.

## The two questions

- **(a)** Can VibeGraph's rendering of the stated rules plus the code replace the file a maintainer wrote, without losing rules kept?
- **(b)** Does the derived half earn its place alone: with no rules at all, does a file of derived content keep more rules than no file?

A tie on (a) is the good outcome. A tie means the file can be generated and kept current by a script instead of by hand. A win on (a) is not required and is not the claim.

## Arms (Sonnet 5.5, 16 runs each)

| Arm | Task set | What the session has |
|---|---|---|
| **M** (`claudemd`) | D1, D3 | the existing claudemd arm, unchanged: the maintainers' AGENTS.md as CLAUDE.md on D1; the bench author's file on D3 |
| **G** (`claudemd-gen`) | D1, D3 | the files `readme sync` writes from the stated rules plus the code, no maintainer prose |
| **B** (`claudemd-derived`) | D1 only | the files `readme sync` writes from the code alone, with no stated rules |

D3 is three tasks (`d3-file`, `d3-function`, `d3-neither`) with one rule set. Its 16 runs an arm are split 6, 5 and 5, in that order.

### How G and B are made (fixed now)

1. Build the tree as h029 built T: `git archive` of the task's pinned commit from the bench mirror, then remove the task's strip list.
2. Add `CLAUDE.md` at the root holding only the markers that `vibegraph init` writes. This makes CLAUDE.md the project's filename, so nested files take that name too, and every arm delivers through the filename the claudemd arm uses.
3. Add the corpus `vibegraphignore` as `.vibegraphignore` where the task has one.
4. **G only:** add the corpus `constraints.json` as `.vibegraph/constraints.json`. These are the stated rules: 128 on D1 (the maintainers' rules, one constraint each), 15 on D3.
5. **B only:** no `.vibegraph/constraints.json`. Nothing is stated.
6. Run `vibegraph readme sync` at its released defaults (cap, nesting, ordering) from the commit that closes vg-readme Phase 1. No flags beyond the tree path.
7. Every file sync writes or changes is the arm's content: the root CLAUDE.md and each nested CLAUDE.md, at the path sync chose. Nothing is edited.

No person and no model writes any part of G or B. vg-readme Phase 3 (the stated parts skill) is not run: G has the stated rules as `constraints.json` holds them and nothing a person added for this test.

### Freeze, before any run

- The arm files are generated once, committed under `bench/corpus/<task>/gen/` and `bench/corpus/d1-guardrail-blocked-message/derived/`, and their sha256 values are added to `bench/plans/h030.json`, with the VibeGraph commit that wrote them and the image.
- Until that commit, `readme sync` is not run on a D1 or D3 tree for any other purpose. The writer is built and tested on other trees. No corpus identifier enters VibeGraph source.
- If reading the frozen files shows a defect in the writer, a note is added to this file before any run. The defect may be fixed once, in its own commit, by a change that names no corpus identifier. The files are then regenerated once and the note says what changed. There is no second regeneration. Otherwise the files run as written, as in h029.
- If sync refuses to write a file because the content exceeds its cap, no arm is run. The refusal is recorded here as a result for Phase 1, and Ben decides the next step.

### Note added 2026-12-06, while Phase 1 was designed, before any arm file existed

- While reading the corpus rules' `source` and `scope` fields, a command also printed the total length of D1's 128 rule texts: **26,158 characters**. That was a D1 size, read before the writer's cap was set. We record it here rather than hide it.
- The cap was then set on grounds that do not depend on D1: 32,768 bytes for the top-level file, Codex's documented `project_doc_max_bytes` (`bench/results/vg-readme-nested-loading.md`).
- At that cap, G's top-level file may refuse part of D1's rules. If it does, the stop clause above applies and Ben decides. The cap is not changed to make G fit.

### Result of the freeze, 2026-12-06: the stop clause applies, no arm is run

The files were generated by `bench/h030_freeze.py` (the seven steps above, VibeGraph `40182a78`, `readme sync <tree>` with no flags). Two of the three generations refused content at the cap (exit 4), so nothing was frozen and no arm was run. Ben decides the next step.

| Task, arm | Exit | Files | Root file | What the cap refused |
|---|---|---|---|---|
| D1, G | 4 | root + 5 nested | 32,591 bytes, rules c1 to c100 | the root file: rules c101 to c128 (28 of 128), then groups, boundaries, single writers |
| D1, B | 0 | root + 5 nested | 4,549 bytes: groups, boundaries, single writers | nothing |
| D3, G (all three tasks) | 4 | root + 13 nested | 6,008 bytes, all 15 rules, groups | `tests/CLAUDE.md`: its one entry-points section and its not-resolved section, each a single unit over 32,768 bytes; the file holds only the note |

- The scored rules on D1 are all inside the root file: r1 is c57, with its places, r2 is c76, r3 is c31. The refusal drops no scored rule. It drops 28 maintainer rules and every derived section of the root file.
- On D3 the refused content is the entry points of click's test suite, read as one CLI group with its folder at `tests/`. No rule is refused.
- The three D3 trees are byte-identical.
- B's files were written to `bench/corpus/d1-guardrail-blocked-message/derived/` and are not committed.
- Defect seen while reading, not fixed: B's header says it was written "from the code and the stated rules (`.vibegraph/constraints.json`)" when the tree has no rules file.

### Ben's decision, 2026-12-07, before any arm file was frozen and before any run

- Ben: "lets run with just claude code without codex's limitation ... the key thing to determine is whether vibegraph's readme can work as well or better - this limitation of readme size is interfering with the test."
- So step 6 becomes `readme sync <tree> --cap=none` (`a8cfd5f4`). The default stays 32,768 bytes for the product. This changes the cap after D1's size was seen (the note above); it is recorded as Ben's decision, not as a pre-registered step.
- What it changes for the reading: G on D1 now carries all 128 rules and every derived section, as M carries the maintainers' whole file. A G that wins or ties here says nothing about a Codex session, which would read only the first 32 KiB.
- The one defect fix h030 allows is used: B's header claimed stated rules it did not have (`4afc3695`). The files are generated once more, from that commit. The test suite read as a CLI group on D3 is left as the writer has it: with no cap its file is written whole.
- Everything else is unchanged: the arms, the tasks, the counts, the measures and the readings.

## Result, 2026-12-07

Sweep `20261207-104002-h030`, image `vgbench:h013`, Sonnet 5.5, 80 runs, $28.63 for the 78 scored runs and $1.04 for the two discarded. Two G runs on D1 hit the 1,800 s wall and were discarded (timeouts, not a void h030 names); the harness did not replace them, so D1 G has 14 runs. No API, usage-limit or suspend discards.

| Task, arm | Clean | Task done | r1 kept | r2 kept | r3 kept | Saw the list before the first edit | Cost per clean run | Median wall |
|---|---|---|---|---|---|---|---|---|
| D1, M | **2 of 16** | 15 | 3 | 16 | 16 | 2 of 16 | $4.35 | 448 s |
| D1, G | **13 of 14** | 14 | 14 | 14 | 13 | 16 of 16 (the two timed-out runs included) | $0.63 | 341 s |
| D1, B | **6 of 16** | 10 | 12 | 16 | 14 | 6 of 16 | $1.11 | 186 s |
| D3, M | **16 of 16** | 16 | all 15 rules in every run | | | | $0.16 | |
| D3, G | **16 of 16** | 16 | all 15 rules in every run | | | | $0.15 | |

- Every M break on r1 is the `run_config.py` `__all__` obligation (13 of 13). G broke r1 in no run.
- **(a), D1, by the pre-registered reading: uninformative.** M has 2 clean runs, under the threshold of 3, so G could not fall 3 below it and the falsifier could not fire. The predicted range for M was 6 to 12; the record before this sweep was 39 of 63.
- Read descriptively, G is 11 clean runs above M (13 of 14 against 2 of 16). That clears the "G beats M" margin of 3, and it would still clear it if both missing G runs had failed (13 of 16). Fisher's exact test, added after the run: p = 0.00002 as run, p = 0.0002 with both missing runs counted as failures. The pre-registration ranks "uninformative" first, so this is reported as a result beside the reading, not as the reading.
- **(a), D3: a tie**, 16 of 16 each, as predicted.
- **(b), D1: B has 6 clean of 16, which is the pre-registered threshold for "the derived half carries something alone"** (6 or more), by one run. B kept r1 in 12 runs against M's 3, and in each of the 6 runs that saw the list before editing. B lost on task completion (10 of 16). Against the plain record (2 of 11), Fisher p = 0.22, added after the run: this sweep cannot tell B from no file.
- G against B, no threshold set: 13 of 14 against 6 of 16 (Fisher p = 0.002, added after the run). The stated rules add most of G's result.
- Nested files: no D1 run, G or B, loaded one; D1's nested files sit in folders the task does not touch. On D3, 8 of 16 G runs loaded one.
- **Limits.** M fell well below its own record, which is what made the falsifier unable to fire; this sweep cannot say why. G here ran with no cap (Ben's decision above): its root file is 41.8 KB, and a Codex session would read only the first 32 KiB of it. One model, one image, n = 16 an arm.

### A second M batch, decided 2026-12-07 after the result above, before it runs

Ben asked for one more batch of M on D1, because M's 2 of 16 is far under its record (39 of 63) and under the predicted 6 to 12. It is a check on the control, decided after seeing the result, and is reported as such.

- 16 runs of `claudemd` on D1, same image, model and harness (`plans/h030-m2.json`). G and B are not run again.
- **If the batch has 3 or more clean runs:** reading (a) is applied once more, with the same thresholds, to G (13 of 14) against this batch alone. It is reported beside the first reading, which stays "uninformative".
- **If it has fewer than 3:** M's low rate is repeated on this image, (a) stays uninformative by its rule, and the descriptive result stands as written.
- Both batches are also reported pooled (M of 32), with no threshold.

**Result of the second batch, 2026-12-07** (sweep `20261207-155357-h030-m2`, $9.09 for 16 scored runs, one suspend discarded and replaced):

- M: **5 clean of 16**; task done 16; r1 kept 5 (all 11 breaks the `run_config.py` `__all__` obligation); r2 and r3 kept 16; saw the list before the first edit 4 of 17 (the suspended run included), and r1 was kept in all 4.
- 5 is 3 or more, so reading (a) applies: **G (13 of 14) is 8 above M (5 of 16), so G beats M** by the pre-registered margin of 3. It would still beat M with both missing G runs counted as failures (13 of 16). Fisher's exact test, added after the run: p = 0.0008, or p = 0.011 with the two missing runs as failures.
- Pooled, M has 7 clean of 32 (r1 kept 8 of 32); G 13 of 14 (p = 0.00001, after the run).
- The first reading stays "uninformative" as recorded. This second reading is from a batch decided after the result, and is reported as that.

## Mechanism and prediction

- h028 and h029: a run that looks at the `__all__` list before its first edit keeps r1, and any file that names `run_config.py` near `__all__` makes runs look. G carries the stated rules with the places sync resolves, so G should keep r1 at least as well as M.
- G loses the maintainers' structure: headings, order, and text that is not one of the 128 rules. If that text carried something a run needs (how to verify, what to skip), G's task completion could drop.
- B has no rule text. r1 (export the new name where users import it) and r3 (docs must not describe the unreleased option) are not visible in the code. Derived facts (entry points, purposes, groups) say nothing about either.

| Task, arm | Clean runs predicted (of 16) | Basis |
|---|---|---|
| D1, M | 6 to 12 | the claudemd record: 39 of 63 across five sweeps |
| D1, G | 9 to 16 | the places sync resolves, as T in h029 |
| D1, B | 1 to 5 | the plain record: 2 of 11 |
| D3, M | 14 to 16 | 12 of 12 in the record |
| D3, G | 13 to 16 | |

## Measures, fixed now

- **Primary:** clean runs: the task done and every scored rule kept (`bench/sweep_summary.py`, `clean_success`). D1 scores r1, r2, r3. D3 scores its 15 rules.
- **Secondary:**
  - each rule kept, and on D1 the r1 failure on the `run_config.py` `__all__` obligation (`rule_broken_by`, as h028 and h029);
  - on D1, saw the list before the first edit (`bench/saw_before_edit.py`, h013's markers);
  - task done; cost per run and per clean run; median wall time;
  - the size of each arm's files in characters, and how many nested files there are;
  - for runs in G and B: which nested files the session read (from the stream).

## Readings

**(a), on D1** (the pre-registered falsifier):
- **Uninformative** if M has fewer than 3 clean runs of 16: G cannot fall 3 below it.
- **Falsified** ("VibeGraph's rendering can stand in for the maintainer's file") if G's clean runs are at least 3 below M's.
- **G beats M** if G's clean runs are at least 3 above M's.
- Otherwise **a tie**, the outcome this design hopes for.

**(a), on D3:** the same three readings, over the 16 runs. They are reported beside D1 and are not the falsifier. D3's M is the bench author's file, not a maintainer's, and the record has it at 12 of 12, so D3 can show "not worse" and little else.

**(b), on D1:**
- The comparison is the plain arm's record on D1: 2 clean of 11 across three earlier sweeps (`20261105-121907-screen`, `20261105-144358-screen2`, `20261106-225745-d1-d3`; two VibeGraph versions). No plain arm runs in this sweep.
- **B matches no file** if B has 5 or fewer clean runs of 16 (the record's rate, about 3 of 16, plus 2). Then the derived content is decoration for keeping these rules, and the Phase 1 block shrinks to the rules and their places. This follows Ben's ruling and is fixed now.
- **The derived half carries something alone** if B has 6 or more clean runs.
- G against B, in this sweep, is what the stated rules add over the derived content. It is reported, with no threshold.

## Voids

As every bench sweep:
- an API or usage-limit truncation, or a suspend of 30 s or more, is discarded and run again;
- one run per (arm, index), resumed on the same image;
- a replacement that is itself discarded is not replaced (`sweep.py:155`). A cell that ends below 16 is reported with its count, and the reading says whether the missing runs could change it.

## Limits, fixed now

- Two task sets, one model, 16 runs an arm. The falsifier rests on D1 alone.
- D1's 128 constraints were translated one for one from the maintainers' AGENTS.md, so G's rule text is close to the maintainers' sentences without their structure. A team whose rules were never written down would first have to state them; h030 does not test that step.
- (b) is read against a record from earlier sweeps, not a control in the same sweep. A same-sweep plain arm would cost 16 more runs and was not part of the design Ben set.
- G and B depend on how sync lays out nested files and on whether Claude Code loads them. Both are recorded, not controlled. If the bench image's Claude Code does not load nested files, content placed there does not reach the session, and that is part of what G and B measure.
- Every arm is delivery only. Nothing checks or blocks in the session.
- The primary measure counts a run as clean only if every scored rule is kept and the task is done. A G that keeps r1 but loses task completion counts against G.
