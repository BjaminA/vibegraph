# h017-translate-intent

- **Status**: falsified 2026-11-20 (LOG), and **withdrawn 2026-11-30 (Ben)**, except one line that stays a product behaviour: "state a boundary, report whether it is already broken and where". Claude never proposes the rule itself. A possible interview skill depends on h025. Pre-registered 2026-11-19, before anything was built.
- **Runs that showed it**: none yet. Follows h016 (falsified) and the convergence in `bench/FINDINGS.md`.
- **Category**: a product question, not a failure category.
- **Layer**: Verbs and gate (what can be stated and checked), reached through a skill.

## The claim, sharpened (Ben, 2026-11-19)

Not "we find your rules". The skill takes intent stated in English and returns three things:

1. **Expressible or not**, and as which verb. When not, which verb would be needed.
2. **The check**, validated by the grammar.
3. **Whether the code already breaks it, and where**: the check's verdict on the code today, with its offenders, or why it is unverifiable.

The third is what a README cannot do, and it does not depend on the agent's judgement, which is where h013 and h014 both ended. A person ratifies, as always.

## Mechanism

The verbs (`constraint_grammar.ts`, `quality/verbs/`, `constraints kinds`) state checks; `constraints add --dry-run` validates one and `checkStatedRules` (`constraint_report.ts`) gives its verdict on the code today. If translation is a product, a model given the menu turns a stated rule into a faithful check often enough, and cheaply enough for a reviewer, that the third output reaches the person for most expressible rules.

## Input

The 199 human-sourced rules of h016 test 1 (openai-agents-python 81, fastmcp 81, hono 37), each with its repository's calibration tree at its pinned commit. pydantic-ai stays out (h016: it ran out of memory). The rules are the input here, not a yardstick: the question is what happens to each.

## Three measures, all pre-registered

- **M1, expressibility (the product ceiling, tracked in `bench/FINDINGS.md`):** the fraction of the 199 for which the skill returns a check a fresh judge calls **faithful**: a violation of the check is a violation of the rule, and the rule's main case is caught. A check that catches only part of the rule is counted apart as **partial**, never as faithful.
- **M2, precision:**
  - of the checks returned, the fraction judged faithful;
  - of the "already broken" verdicts at the pinned commit, the fraction whose offenders a judge confirms break the rule.
- **M3, reviewer effort:** a fresh judge acts as the reviewer and marks each returned check accept, accept with an edit, or reject. Reported per accepted rule: edits plus rejects, and the characters the reviewer had to read.

## Prediction

M1 between 5% and 20% (h016's lower bound 3.5%; 11% on this repository by hand). M2 above 70% for checks; the "already broken" verdicts above 70% too. M3 under one edit or reject per accepted rule.

## Falsifier

For the claim that translation is a product: **M2 for checks under 70%**, or **M3 over one edit or reject per accepted rule**. Either one means a person spends more correcting than the third output saves. M1 has no bar: it is the ceiling, reported whatever it is.

## What it unblocks

Enforcement. D2 could never test blocking, because no real task had a rule with a check. This route produces rules with checks by construction, so a blocking test (hooks with these checks against hooks without them, on tasks that tempt a violation) becomes possible for the first time. It is its own hypothesis, after this one.

## Fixed before any run (2026-11-19; Ben's go given the same day)

**The skill:** `/vibegraph-translate`, branch `h017-translate` at `2ea2626f` (`scripts/cli/claude-skills/vibegraph-translate/SKILL.md`, 2,149 characters). Two product changes came with it, each tested: `constraints add` reads through the envelope cache (it rebuilt the whole project on every add), and its dry run lists the offenders of a VIOLATED verdict (the third output had no "where" before).

**The image:** `vgbench:h017`, built from that commit.

**The session shape:** one Claude Code session per repository (`bench/translate_run.py`).
- Sonnet 5.5, at most 800 turns, a 4-hour wall, 2 CPUs and 8 GB (D1's tree ran out of memory in 4 GB).
- The envelope cache is filled first, with no credential.
- The input is `/out/rules.json`: each rule's id, its Rule column and its Governs column, nothing else.
- The output is one JSON line per rule in `/out/translations.jsonl`.
- WebFetch and WebSearch are denied. No hooks. Dry runs only: a run that stores a rule is recorded as such.
- Order: hono (37 rules) first, as a check that the harness works; then fastmcp and openai-agents-python (81 each). A harness failure on hono is fixed and recorded before the others run.

**The cost estimate:** $3 to $10 a session, $10 to $25 in all, plus the judges. A run whose machine slept 30 s or more is void and run again.

**The judges:** `bench/translate_judge.md`, fixed now: a fresh judge per batch of at most 41 rules, given the rules, the translations and the tree, never this file. Per translated rule:
- **faithful:** FAITHFUL, PARTIAL or WRONG (M1, M2);
- **reviewer:** ACCEPT, EDIT or REJECT (M3), as a person reviewing the line would;
- **where:** for VIOLATED, whether the first offender listed breaks the rule (M2's second half): CONFIRMED or NOT.

Characters to read per accepted rule are measured from the translation lines themselves.

## Deviations during the runs (recorded as they happened)

- **The judge was given the check kinds' names** (one line each), the same list for every batch. The fixed prompt said "a check kind you know of", which leaves a fresh judge without the menu the translator had.
- **fastmcp's first run (h017a) is void.** Its warm step ran out of V8's own heap (exit 134 after 793 s) inside the 8 GB container, so the cache stayed cold. The agent's first dry run then started a cold analysis, Claude Code moved it to the background, and the agent ended its turn waiting: 12 turns, no translations, $0.14. The machine also slept 60 s during the run. openai-agents-python never started: WSL restarted.
- **The harness changed for the re-runs:** Node's heap limit raised to 6 GB (`NODE_OPTIONS=--max-old-space-size=6144`) for the warm step and the session, the container to 10 GB, and a failed warm step now stops before a session starts. fastmcp's warm step then finished in 741 s (cache 6.6 GB). hono's run (h017a, warm 13 s) is kept as it was.

- **fastmcp's second run (h017b) is void too, and it is the main finding of the run.** On the warm cache, one `constraints add --dry-run` took about 2.5 minutes and more than 6 GB: it loads the whole envelope (the cache is 6.6 GB) to check one rule. At a 6 GB heap the dry runs ran out of memory; run in parallel the kernel killed them; at 13 GB, one at a time, they completed, and the agent ended its turn waiting on a monitor, which ends a `claude -p` session. 8 turns, no translations, $0.39, and the machine slept. **The skill's third output cannot run rule by rule on a repository of this size:** the scaling limit, in the feature this hypothesis tests.
- **So, recorded before the re-runs (2026-11-20):** fastmcp and openai-agents-python run **translate-only** (`--translate-only`): the same skill and fields, without step 4, and no warm step. `bench/translate_verdicts.mjs` then computes every check's verdict and offenders on the host in one envelope load, with the add path's own steps in its order (`validateConstraintInput`, `irrelevantCheck`, `checkStatedRules` with the parse failures). The third output is computed by the same code; what is lost is the agent's chance to repair a check after a refused dry run, which can only lower precision. On hono the host-side verdicts match the in-session ones exactly (I03 violated, I13 unverifiable; 13 s).

## Found on the way (product, not yet fixed; the image stays fixed for the measurement)

- **`import-only` misses a `node:`-prefixed module.** hono I13: a check on `node:async_hooks`, the code's own spelling, reads "no file imports it"; with `async_hooks` the import is found. A rule written as the code spells it should match.
- **Partly parsed TypeScript caps what a check can say.** The same check with the right spelling stays UNVERIFIABLE because 5 files that could hold the import were only partly read (`src/types.ts`: 671 constructs dropped). The verdict contract is right to refuse the pass; the parse is what limits it.
- **`co-changes` cannot answer outside a run.** The agent chose it 6 times; every one read UNVERIFIABLE ("no run delta was supplied"). The menu does not say it needs a diff.
- **`symbols` was misread.** fastmcp I32 put a module path in `symbols` (`["mcp.types"]`), which matched nothing, so the check passed on nothing. The menu's wording invites it.

## Result (2026-11-20). h017 is falsified.

Runs: hono h017a (in-session dry runs, $0.14); fastmcp and openai-agents-python h017c (translate-only, $0.16 and $0.12; verdicts on the host, 647 s and 488 s). Judged by six fresh judges (`bench/results/h017/judge_*.txt`), tallied in `bench/results/h017/tally.json`.

| | hono | fastmcp | openai-agents | **all** |
|---|---|---|---|---|
| rules | 37 | 81 | 81 | **199** |
| checks returned | 2 | 13 | 4 | **19** |
| FAITHFUL / PARTIAL / WRONG | 0 / 2 / 0 | 2 / 10 / 1 | 0 / 4 / 0 | **2 / 16 / 1** |
| ACCEPT / EDIT / REJECT | 0 / 2 / 0 | 4 / 7 / 2 | 0 / 3 / 1 | **4 / 12 / 3** |
| VIOLATED, first offender confirmed | 0 of 1 | 1 of 5 | – | **1 of 6** |
| "no check": judge agrees / disagrees | 32 / 3 | 63 / 5 | 69 / 8 | **164 / 16** |

- **M1, expressibility (the ceiling): 2 of 199 faithful (1.0%), 16 more partial (8.0%).** If every partial were made faithful and every one the judges said a kind could state were stated, at most 34 of 199 (17%) have any checkable part.
- **M2, precision: 2 of 19 checks faithful (11%), against the 70% bar. Falsified.** Of the 6 "already broken" verdicts, the first offender breaks the rule as meant in 1.
- **M3, reviewer effort: 15 edits or rejects for 4 accepted rules (3.75 per accepted rule), against a bar of 1. Falsified.** Characters to read per accepted rule: 242.

**What failed, from the judges' reasons:**
- **Scope, mostly.** 12 of the 16 partial checks and 5 of the 6 unconfirmed "where" verdicts flag tests, examples or scripts the rule does not govern: `files: []` forbids everywhere, `allowTests` left off, a scope inverted. The judges named a small fix for most.
- **Shallow translation.** In all three sessions the agent read the menu, ran one survey command, and wrote every line from a generated script. It did not search the code for each rule's names (the skill's step 3).
- **The verbs' reach.** 164 of the 180 "no" answers are right: the rules people write are mostly about behaviour (what a function returns, ordering inside a call, data flow, run-time state) and judgement, which no static check states.

**What this says about the frame.** Taking intent from a person is the right frame (FINDINGS.md), but with today's verbs it reaches about 1% of the rules people actually write, faithfully, and at most 17% partly. Better translation can lift precision (most failures are scope), not the ceiling. One pattern the judges proposed four times is worth its own look: binding a rule to the project's own check or test (`command`: hono's declaration-emit test, openai-agents' released-API contract check, fastmcp's `loq check`). That turns a behaviour rule into a checkable one through code the project already has.

**Not changed after the runs:** the bars, the judge prompt, the measures.
