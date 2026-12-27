# h032-place-wider

- **Status**: pre-registered 2026-12-25, before any run.
- **Origin** (Ben, 2026-12-25): the place result rests on one task, one rule and one model, and no search it was compared with knew the task.
- **Layer**: wording of a context file. No product code changes; four harness arms.

## Questions

1. Does a search that also knows the task do as well as the places VibeGraph chose?
2. Does simply telling the agent to search do as well?
3. Does naming the place help on a second model, and on a second task with other rules?

## Part A: the search that knows the task (D1, Sonnet 5.5, image `vgbench:h013`)

**A zero-token look, made before this file was written.** The `src` files that contain `__all__` were ranked by the words of the task prompt. Where `src/agents/run_config.py`, the file that holds the obligation, came:

| Ranking | Rank |
|---|---|
| distinct code-shaped words from the prompt | 5 |
| distinct words the prompt puts in backticks | 9 |
| count of code-shaped words | 2 |
| BM25, code-shaped words | 5 |
| BM25, words in backticks | 6 |
| **BM25, every word of the prompt over three letters, identifiers split into parts** | **1** |
| BM25, every word, identifiers split | 1 |

The last two are the ordinary way to search code for a task. So **an ordinary task-aware search finds the right file, with no code graph**. The arm uses the strongest of them, because a weak rival would flatter VibeGraph.

| Arm | Runs | The maintainers' file, plus |
|---|---|---|
| **P** `claudemd-pointer` | 24 | h028's line, byte for byte: VibeGraph's three places |
| **SB** `claudemd-bm25` | 24 | the same words, with that search's top three: `run_config.py:559`, `handoffs/__init__.py:377`, `run.py:163` |
| **SI** `claudemd-searchfirst` | 24 | "Before you edit, search the code for each name this rule puts in backticks, and read the matches in the files your task touches." No place is named. |
| **C** `claudemd` | 12 | nothing: a check that the task still has room |

**Primary:** runs that broke the `run_config.py` `__all__` obligation, SB against P and SI against P, two-sided Fisher, Holm over the two. **Secondary:** clean runs; saw the list first (h013's two markers); cost.

**Readings, each comparison:**
- p < 0.05 after Holm: VibeGraph's places beat it (or it beats them).
- otherwise, within 2 of 24: no advantage for VibeGraph's places was found.
- otherwise: not distinguished.
- *Uninformative* if C breaks it in fewer than 3 of 12.

## Part B: another model, another task

**Second model:** Haiku 5.5 (`claude-haiku-5-5`). Opus was tried in earlier sweeps and leaves too little room on D1.

**Second task:** `d3-neither` (click, fifteen rules, three needed: r3, r7, r11).
- **U** `claudemd-unplaced`: those three rules reworded so that they name no file, function or class that says where they apply. The other twelve are untouched.
- **L** `claudemd-placed`: U plus one line under each of the three with the definitions it governs (`file:line`).
- We wrote both the rules and the rewording. The places are the ones the original rules name, **not** VibeGraph's: the reworded rules name nothing it could look up. So this asks whether *a place* helps, and says nothing about finding it.
- One of the untouched twelve (r15) still mentions `open_stream`. That can only make U do better.

**The screen, 8 runs a cell, for selection only.** Its runs are never pooled into a result.

| Cell | Control |
|---|---|
| B1 | D1, Haiku, C |
| B2 | D3, Sonnet, U |
| B3 | D3, Haiku, U |

A cell goes on if at least 3 of its 8 break the obligation (D3: any of r3, r7, r11) **and** at least 4 of its 8 do the task. A cell that does not is reported as no room, and is not rerun with another wording.

**Main runs for a cell that goes on:** 24 fresh controls and 24 with the place (B1: C and P; B2 and B3: U and L).

**Primary, each cell:** runs that broke the obligation. Two-sided Fisher, Holm over the cells run. **Secondary:** clean runs, task done, each rule alone.

**Readings, each cell:** p < 0.05 after Holm and the place ahead: naming the place helps there. Otherwise: not shown there.

## Fixed

- No second batch, whatever the result. No arm or wording changes after the first run.
- Three sessions at a time throughout.
- Voids as every sweep: a truncation by the API or a usage limit, or a suspend of 30 s or more, is discarded and run again. A timeout is not replaced.
- File hashes are in the `bench/plans/h032-*.json` files.

## Prediction

- **A.** P 0 to 1 of 24 broken, SB 0 to 2 (no advantage found), SI 2 to 8, C 6 to 9 of 12.
- **B1.** Room; the place helps. **B2.** Little room, perhaps none: "never opens one directly" may be enough to send Sonnet looking. **B3.** Room; the place helps, less than on D1.

## Limits, fixed now

- Part A is still one task, one rule and one model.
- Part B's second task has our rules, our rewording and our places.
- SB was picked as the best of seven rankings with the answer known. That favours the search, on purpose.

## Screen result and a harness fault (written 2026-12-25, before any main run of part B and with no part A run finished)

**The fault.** Six of the twelve Haiku runs on D1 were discarded as "suspended". The machine had not slept. The host corrects Linux's clock by about 0.7 s every half minute, and the check added those corrections up (1.84 to 2.13% of every run of that sweep, kept or discarded), so any run over about 25 minutes was thrown out. The check now counts only jumps of 5 s or more (`bench/vgbench/sleepwatch.py`). The voiding rule above is unchanged: it says *a suspend*, and there was none. Part A had been running for about five minutes; it was stopped with no run finished, and resumed on the same schedule.

**The screen**, on the eight runs scheduled in each cell:

| Cell | Broke the obligation | Did the task | Decision |
|---|---|---|---|
| B1, D1, Haiku | 4 of 8 (runs 2, 3, 4, 6) | 4 of 4 scored; the other 4 were not scored | **goes on** |
| B2, D3, Sonnet | 0 of 8 | 8 of 8 | no room |
| B3, D3, Haiku | 0 of 8 | 8 of 8 | no room |

- Runs 2, 4, 5 and 7 of B1 were discarded by the fault, so the oracle never ran on them. Their breaks are read from the kept diff: whether the new names were added to `run_config.py`'s `__all__`. That reading agrees with the oracle on all six runs that have both. Run 5 also hit the 30-minute cap.
- **Counting only the six runs the faulty check kept (0, 1, 3, 6 and the replacements 102 and 104), B1 broke it in 2 of 6, below the bar of 3.** The decision rests on reading the discards as valid runs. The screen's runs are not pooled into any result.
- B1's main runs are the only cell of part B, so Holm over the cells is over one.

## Part A result (written 2026-12-26, before any part B main run was read)

84 of 84 runs scored, none discarded. The sweep was paused overnight at 55 and resumed on the same schedule and image; three runs cut off by the pause were run again from the start. The arms' results were not read until all 84 were in.

| Arm | Broke the `run_config.py` obligation | Clean | Saw the list before editing the file | Mean cost |
|---|---|---|---|---|
| **P** VibeGraph's places | 0 of 24 | 24 of 24 | 24 of 24 | $0.56 |
| **SB** the task-aware search's places | 0 of 24 | 22 of 24 | 24 of 24 | $0.58 |
| **SI** "search first", no place | 6 of 24 | 18 of 24 | 15 of 24 | $0.60 |
| **C** the rule alone | 4 of 12 | 8 of 12 | 6 of 12 | $0.54 |

C broke it in 4 of 12, so the comparison is informative (the floor was 3).

- **SB against P:** p = 1.00. By the readings fixed above, **no advantage for VibeGraph's places was found**. An ordinary search that knows the task does as well.
- **SI against P:** p = 0.022, Holm 0.044. **Naming the places beat telling the agent to search.** This is close to the line, and one run the other way would have crossed it.
- **Clean runs:** SB against P p = 0.49; SI against P p = 0.022 (secondary, not corrected). SB's two unclean runs lacked a test that imports the new names from `agents`, another part of the same rule.
- **Not planned:** SI against C, 6 of 24 against 4 of 12, p = 0.70: the instruction to search showed no benefit. In none of SI's six breaks did a command search the code for `__all__`; the only two mentions are in test files those runs wrote.

## Part B result (written 2026-12-26)

48 of 48 runs finished: 36 scored, 12 stopped by the 30-minute limit and, as fixed above, not replaced. The sweep was paused once for two hours at 10 runs and resumed on the same schedule and image; three runs cut off by the pause were run again from the start.

| Arm, Haiku 5.5 | Scored | Timed out | Broke the `run_config.py` obligation | Clean | Saw the list first |
|---|---|---|---|---|---|
| **C** the rule alone | 17 | 7 | 6 of 17 | 11 of 17 | 8 of 17 |
| **P** VibeGraph's places | 19 | 5 | 0 of 19 | 18 of 19 | 17 of 19 |

- **Primary:** p = 0.006. One cell was run, so Holm changes nothing. **Naming the place helps on Haiku 5.5 too.** Clean runs, secondary: p = 0.037.
- **The timeouts.** A quarter of the runs have no score. Read from their diffs, as the screen's discards were, all 5 of P's added the new names to the list. Of C's 7, 4 did, 2 did not, and 1 had changed no file. That gives 8 of 23 against 0 of 24 (p = 0.002). In the worst case, where every unscored C run kept it and even one unscored P run broke it, the result would not hold (6 of 24 against 1 of 24, p = 0.10).
- P's one unclean run left the names out of the package's top-level export list, another part of the same rule. The line names that place too.
- **B2 and B3 were not run:** no room, as the screen decided. So the place result is now on two models, and still on one task and one rule.

- **A finished run was lost to the pause (found in the recount).** P's run 20 had ended, and its oracle had passed every check, when the pause stopped the sweep before the score was recorded. Its repeat timed out, and the repeat is what is counted. With the first attempt counted instead: 6 of 17 against 0 of 20, p = 0.005.
- **How often "search first" searched (part A, counted afterwards):** 7 of 24 runs searched the code for `__all__`, all before their first edit, and all 7 kept the obligation. The six breaks are among the 17 that did not.

## The harness fault in earlier sweeps (checked 2026-12-26)

Three Opus 5.6 runs of D1's hooks arm in sweep `20261223-142415-opus56` were discarded as "suspended" with 31 to 43 s, about 2% of the run, which is the clock-correction pattern and not a sleep. Two of them (3 and 107) had also reached the 30-minute limit and would have been discarded anyway. The third (7) finished. All three added the names to the list. No reported result changes. Eleven of h029's 15 discards are also short (30 to 99 s, 5 to 8% of the run). Kept runs in the same hours show the same share, and h032's later sweeps reached 8% with no sleep, so these were probably clock corrections too. Two were real sleeps (about 2,616 s) and two were usage limits. Read from the diffs, the 11 would not change h029's reading. (Corrected the same day by an independent recount; the first version said thirteen, 5 to 13%, and that they did not match.)

## Correction, 2026-12-27: eight rankings, not seven

The table above lists seven rankings and this file says "the best of seven". Eight were run before any session. The one left out is the count of words in backticks, which ranks `run_config.py` 12th. Three of the eight, not three of seven, put it in their top three. The arm, its places and every result are unchanged. `bench/h032_search.py` prints all eight.
