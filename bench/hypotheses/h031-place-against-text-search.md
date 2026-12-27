# h031-place-against-text-search

- **Status**: pre-registered 2026-12-25, before any run.
- **Origin** (Ben, 2026-12-25): two weak spots of the paper.
  - No arm ever got its places from a plain text search, so nothing shows that VibeGraph's analysis is needed to find them.
  - h028's gain on clean runs was 10 to 15 of 16, two-sided p = 0.08. Its primary measure was narrower.
- **Layer**: wording of a context file. No product code changes; two harness arms.

## Questions

1. Does the line naming the places raise **clean** runs, in a new sample large enough to say?
2. Do places found by a plain text search do as well as the ones VibeGraph chose?

## Arms (D1, image `vgbench:h013`, Sonnet 5.5)

Each file is the maintainers' `AGENTS.md` with at most one line added at the same point. No arm uses VibeGraph in the session.

| Arm | Runs | The added line |
|---|---|---|
| **C** `claudemd` | 24 | none |
| **P** `claudemd-pointer` | 24 | h028's line, byte for byte: the three places VibeGraph ranked first for this prompt |
| **S3** `claudemd-search3` | 16 | the same words, with the first three files of `grep -rlF '__all__' src`, sorted by path, and the first matching line in each: `src/agents/__init__.py:364`, `src/agents/apply_diff.py:400`, `src/agents/decorators.py:12` |
| **SA** `claudemd-searchall` | 16 | every file of `grep -rlF '__all__' .`, sorted by path: 87 files, `src/agents/run_config.py` the 41st |

- **Why two search arms.** S3 has the length of P, so S3 against P asks whether *choosing* the places matters. SA gives up nothing a search finds, so SA against P asks whether a long unranked list is enough. h029's block (77 definitions) suggests that it is.
- **S3 is given a kind form.** Searched from the root, the first three files are all tests; limiting it to `src` helps it.
- S3 names two of P's three files. It lacks the one that holds the obligation, so it is also close to a wrong-place arm.
- The searches ran on the pinned tree with the task's `strip` list applied. File hashes are in `bench/plans/h031.json`.

## Measures, fixed now

- **Primary for question 1:** clean runs (task done and every scored rule kept), C against P, two-sided Fisher exact test.
- **Primary for question 2:** runs that broke the `run_config.py` `__all__` obligation, as h028.
- **Secondary:** each of the two for the other question; saw the list before the first edit (`saw_before_edit.py`, h013's markers); task done; cost.

## Readings, fixed now

- **Uninformative** if C breaks the obligation in fewer than 5 of 24 runs.
- **Question 1.** "The line raises clean runs" is supported if P is ahead and p < 0.05. Otherwise it is not supported, and the paper says so. With 24 a side the test has about 93% power if C is clean half the time, 72% if C is clean 10 times in 16.
- **Question 2, for S3 and SA each**, as rates out of 16 (P's count scaled by 16/24):
  - breaks at least 4 more of 16 than P: VibeGraph's places beat that search's;
  - within 2 of 16: no advantage for VibeGraph's places over that search was found;
  - between: not distinguished.
- h028 and h031 pooled is reported as secondary, and never in place of h031 alone.
- **No second batch**, whatever the result.

## Prediction

| Arm | Broke the obligation | Clean |
|---|---|---|
| C | 11 to 18 of 24 | 6 to 12 |
| P | 0 to 1 of 24 | 21 to 24 |
| S3 | 4 to 9 of 16 | 6 to 11 |
| SA | 0 to 2 of 16 | 13 to 16 |

So: the clean gain is real, the search's top three do not help much, and the full list does as well as VibeGraph.

## Voids

As every sweep: an API or usage-limit truncation, or a suspend of 30 s or more, is discarded and run again. A timeout is not replaced.

## The drifting control, looked at before this run (zero tokens)

The maintainers' file, unchanged, broke the obligation in 2 of 6, 3 of 10, 5 of 16, 6 of 16 (h028), 8 of 15 (h029), 13 of 16 and 11 of 16 (h030) runs.

- **Chance is not excluded.** An exact test that the four December batches share one rate gives p = 0.07; all seven, p = 0.03. h030 against everything before it gives p = 0.001, a split chosen after seeing the data.
- **The same in every sweep:** the opening prompt (29,013 tokens), Claude Code (2.1.318), the model's name, the number of tools, the context file. In December also the image.
- **Different:** file reads (`Read` calls) per run fell from 2.7, 1.5 and 1.8 in November to 0.9, 0.7, 0.6 and 0.8 in December. h029 and h030 ran three at a time, h028 and earlier two.
- **Not visible to us:** whether the model served under one name changed.
- C in this sweep is one more point on that line. No reading depends on it.

## Limits, fixed now

One task, one rule, one model. A new sample of the same case makes the result firmer, not wider.

## Result, 2026-12-25 (sweep `20261225-095143-h031`, 80 scored, none discarded)

| | C | P | S3 | SA |
|---|---|---|---|---|
| Runs | 24 | 24 | 16 | 16 |
| **Broke the `run_config.py` `__all__` obligation** | **16** | **0** | **3** | **3** |
| **Clean** | **7** | **24** | **12** | **11** |
| r1 kept as a whole | 7 | 24 | 13 | 12 |
| Saw the list before the first edit | 5 | 24 | 10 | 11 |
| Task done | 24 | 24 | 15 | 16 |
| Cost a clean run | $1.94 | $0.53 | $0.76 | $0.89 |

**The readings, as fixed.**
- *Uninformative?* No: C broke it in 16 of 24.
- *Question 1:* **supported.** Clean 7 of 24 against 24 of 24, two-sided p < 0.0001.
- *Question 2:* S3 and SA each broke it 3 more times of 16 than P. **Not distinguished**, for both. Fisher p = 0.057 each. On clean runs (secondary) P leads S3 (p = 0.020) and SA (p = 0.007).
- Both search arms beat C on the obligation (p = 0.004 each).

**Against the prediction.** C and P landed inside their ranges. Both search guesses were wrong: S3 did better than predicted (3, not 4 to 9) and SA worse (3, not 0 to 2).

**What it means.** The line raises clean runs on this task. A plain search gets most of the gain, even when its list omits the file that matters. VibeGraph's places were at least as good, and no more than that is shown. No second batch, as fixed.

**The drift.** C is the eighth control batch, 16 of 24. Post hoc: 16 of 48 broke it in sweeps run two at a time, 48 of 71 in those run three at a time (p = 0.0003), wholly confounded with date. Reads per run rose back to 1.5 with no fall in breaks, against the reads theory. Homogeneity: December p = 0.11, all eight p = 0.02.

## Corrections, 2026-12-25 (after an independent audit; no reading changes)

- **Saw the list first.** The table above used three markers, where h013 registered two (`__all__ = [`, `"DEFAULT_MAX_TURNS"`). With h013's two: C 6 of 24, P 24, S3 12 of 16, SA 11.
- **Sessions at once.** h028 did not run at two throughout: it was raised to three after 5 runs (h028, Voids). Of its 16 control runs, 2 ran before that. The split is 10 of 34 at two against 54 of 85 at three (p = 0.001), not 16 of 48 against 48 of 71. The pre-registered drift note above has the same slip.
