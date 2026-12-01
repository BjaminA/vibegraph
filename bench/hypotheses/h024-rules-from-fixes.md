# h024-rules-from-fixes

- **Status**: **falsified at step 1, 2026-11-30** (result at the end). Steps 2 and 3 not run. Pre-registered the same day, before any measurement.
- **Origin**: h023 stopped (plain Claude broke a rule in 1 of 12 short tasks; the block has no support). The field replay showed where real breaks are: in a project's own history, as a mistake and the later commit that removed it.
- **Category**: not a failure category. A product question about finding rules (pillar 1).
- **Layer**: none changed. Step 1 and step 3 use `check` as it is. A defect found on the way is its own hypothesis.

## The question

Can a project's own fix commits give rules that the verb set can state, and do those rules catch later real mistakes in the same project without blocking correct work?

## Why this source, after three negative results

- h014: Claude alone does not find the rules people wrote down (median 1 of 37).
- h016: rules derived from the code's structure held 2 and caught 0 over a year of two repositories.
- h017: translating stated intent gave 2 of 199 faithful checks.

Two things those results have in common. The rule came from prose or from the code as it stands, and nothing outside the check said the rule mattered. A fix commit is different on both counts: it is a structural change a person made because something was wrong, and the later history says whether the same mistake came back.

One warning, stated before the run: h019, h020 and h023 say Claude keeps a rule the code shows. A rule mined from a fix is about what the code did **not** show at the time. That is the only kind worth finding, and it is also the rare kind.

## Design

Corpus: the two public repositories h016 already measured over a year (they parse, and the commit walk exists). The private field project is not used here.

Split: each repository's history is cut at one commit, the midpoint by commit count of the measured year. The cut is fixed before any commit is read. First half = source. Second half = score.

**Step 1, the ceiling. Cheap, and it can stop the test.**

- Select fix commits in the first half by a fixed rule: the subject matches `fix`, `revert`, `regression` or `hotfix` as a word, or the commit closes an issue. No reading before selection.
- Sample up to 60 a repository, seeded.
- One session classifies each from its diff alone, into exactly one of:
  - **expressible**: the fix removes or re-routes a call or an import, or adds a guard beside a call, and one named verb states it (`callers-only`, `import-only`, `calls-through`, `guards`, `layer`, `single-writer`);
  - **structural, not expressible**: a structural fix no verb states (the gap is recorded by kind);
  - **not structural**: a value, a condition, text, a type, a test.
- A second pass by a different session on a 20-commit sample gives agreement.
- Cost cap: $10. Stop and report after step 1 whatever the count.

**Step 2, state.** For each expressible fix, the session proposes one rule with `--as agent`, citing the commit. A rule is kept only if `check` reads `pass` at the cut. A rule that reads `violated` at the cut is recorded as "already broken" and scored apart. Nobody ratifies; nothing blocks.

**Step 3, score. Zero tokens.** Walk the second half. At each commit that touches a rule's scope, run `check`. A new offender is one event. Label by the history alone, with no model:

- **catch**: a later commit removes that offender;
- **stands**: the offender is still there at the head (a false block, or an exception nobody ruled on; counted against the rule);
- the rule **held** if it had no event.

Measured: expressible share (step 1); rules stated per fix read; rules with at least one catch; catches against stands; seconds a commit.

Control: the same walk with h016's census rules on the same window (held 2, caught 0), so a zero here is comparable.

## Predictions

- Step 1: 5% to 15% of fix commits are expressible. Most fixes are value and logic changes. I am not confident above 10%.
- Step 2: at least half of the proposed rules pass at the cut.
- Step 3: at most 1 rule in 5 has any event in half a year. Among events, catches are not fewer than stands.

## Falsifiers

- Step 1 below 5% in both repositories: the source is too thin, the test stops, and the finding is that the verb set does not reach what people fix. The gap list by kind is the output.
- Step 2: fewer than half pass at the cut: a fix does not translate to a rule that is true of the tree, the same failure as h017.
- Step 3: no rule catches anything, or stands outnumber catches: rules from fixes do not generalise past the one mistake that made them.
- Agreement between the two classifying sessions below 70% on the sample: step 1's count is one session's opinion and is reported as such.

## Limits, fixed before the run

- Two repositories, both applications, one year each. A library has a different fix mix.
- A catch here is a mistake a person made and a person removed. It does not say Claude would make it. This test measures whether a rule is true and worth stating, not whether a block is needed.
- "Stands" mixes a false block with a real breach nobody fixed. It is counted against the rule, which is the hard reading.
- The commit-subject filter misses fixes with plain subjects and admits non-fixes. It is fixed in advance so the sample cannot be steered.
- A mistake that never recurs gives a rule that holds and catches nothing. That is a true rule with no measured value; it is reported as held, not as a success.

## Not to do

- No new verb because of a gap seen here. The gap list is a result.
- No rule tuned after seeing the second half. A rule is stated from the first half and frozen.
- No task repository's code is run on the host. The walk parses; it does not execute.

## Result, step 1 (2026-11-30)

Selection by `bench/h024_select.py` (seed 24), judging rules in `bench/h024_judge.md`, counts in `bench/results/h024/step1.json` (`bench/h024_report.py`). Six sessions on one model classified 20 commits each from the diff alone; a second reader on another model classified 20 of the same commits without the first answers.

| Repository | Year | First half | Fix commits | Sampled | Expressible | Structural, no verb | Not structural |
|---|---|---|---|---|---|---|---|
| mealie | 1,722 | 861 | 338 | 60 | 0 | 2 | 58 |
| rallly | 1,794 | 897 | 92 | 60 | 1 (1.7%) | 12 | 47 |
| both | | | | 120 | **1 (0.8%)** | 14 | 105 |

Agreement between the two readers: 19 of 20 (95%). The one difference: the second reader classed one rallly commit expressible (`import-only`) where the first said structural with no verb. Counting it, 2 of 120 (1.7%).

**The falsifier fires: below 5% in both repositories.** The source is too thin. Steps 2 and 3 are not run. My prediction (5% to 15%) was wrong, on the high side.

What people fixed:

- 105 of 120 (88%) are values, conditions, styles, text, queries, dependency versions and tests. No structural rule reaches them, and none should.
- The 14 structural fixes no verb states, by kind: where code runs, client against server (4, all rallly: a component made client-only, a cookie write moved, a server module read in a client file); the wrong function or hook used (4); a missing call or a missing wrapper (3); the order of two calls (2); a template's nesting (1).
- The one expressible fix is also client against server: two cookie helpers that only a server action may call.

One limit found by the run: the judging rules named the six verbs without their options. `import-only` takes `runsIn` (browser or server) and the rules did not say so, which is the one disagreement. The client-against-server kind is 5 of rallly's 13 structural fixes. If every one were statable with `runsIn`, rallly would read 5 of 60 (8%) and mealie still 0. That is one framework's boundary in one repository, noted here and not counted.

What it implies:

- Fix commits are not a source of rules for the verbs we have. With h014, h016 and h017 this is the fourth negative result on finding rules: prose people wrote, the code's structure, stated intent, and now the project's own fixes.
- The mistakes people fix are mostly not structural. A structural rule set guards a small share of what goes wrong in an application of this kind.
- The field project's rules that did catch real mistakes were written by a person about trust and cost boundaries (who may call a metered or privileged path). No such fix appeared in these 120. That kind of rule comes from a person who knows what must not happen, not from the history of what did.
- Not built because of this: no new verb for "where code runs", for call order or for a missing wrapper. Each is one or two repositories' evidence.
