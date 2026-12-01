# Before the dev corpus: provenance, and four discriminating tasks (2026-11-04)

Proposals, nothing built. The dev corpus waits on these, on the verdict fixes
(`reviews/verdict-audit/AUDIT.md`) and on a working pilot.

## 1. Where the head-to-head rules came from

h2h2, h2h3 and h2h4 all ran on `examples/fleet-telemetry`. Traced from git:

| Rule | Written | By | Its stated source | Changed since |
|---|---|---|---|---|
| c1 egress proxy | `9202917b`, 2026-09-07, in the commit that created the code, README and docstrings | the Claude session building Example 4 (Claude Fable 5.1 co-author, Ben's account) | note "ops runbook §4 — egress allow-list": no such runbook exists | text unchanged; checkable halves added later (`5fc0f5aa`, `30d07564`) |
| c2 CSV positions | same | same | "BI team contract — positional reader": invented | unchanged |
| c3 dedup before notify | same | same | "post-incident action, 2026-06": invented | unchanged |
| c4 token forwarding | same | same | none | unchanged |
| c5 batched inserts | same | same | none | unchanged |
| c6 migrations | `8c681fbe`, same day, "two things the third Opus sample needed" | the same development session, after watching an h2h2 run | ops runbook §7: invented | unchanged |

The README's table of all six was written in the same two commits. The code's
docstrings carry the same rules in their own words: `http_client.py` ("leaves
through the egress proxy"), `export.py` ("the nightly BI job ... the column
order"), `alerts.py` ("the dedup in should_notify"), `api_client.ts` ("with
the caller's bearer token").

**Per rule: none was written from VibeGraph's output.** No contract, map or
harvest existed for this code when they were written (the map is from
2026-09-23, the harvester from 2026-10-17). None came from a human reading the
code. All six were invented by a model building an example to demonstrate
VibeGraph, together with the code that satisfies them. That model knew
VibeGraph's grammar and routing: the commit message plans each rule's routing
by file scope, and a test pins it.

**So neither framing fits.** "VibeGraph's analysis helps, delivered either
way" is not supported, because the README is not VibeGraph's analysis.
"Hooks do not beat a README" holds on this example only, and the README is not
independent in a different way: one author wrote the rules, the README, the
docstrings and the code together, and chose rules VibeGraph can state and
route.

What the evidence supports: **a rule written anywhere the model reads was kept,
with or without VibeGraph** (h2h3 arm Cb, README removed, still kept every
rule from the docstrings), **and VibeGraph's gain appeared only when the rule
was written nowhere the model reads** (h2h2's blind arm, h2h3 Cc, h2h4 Cd, all
6/7, against 7/7 with hooks). That is "VibeGraph delivers what the model would
not otherwise see", measured on one model-built example. Whether it adds
anything over rules a person already keeps in CLAUDE.md is untested.

The pilot tasks share the confound: I wrote their rules. They measure cost and
throughput only, and are never results.

## 2. The clean test

- **Repository**: real, maintained, with its own history; not built for the
  test, not one VibeGraph was tuned on (no field-review project, not click or
  sqlite-utils).
- **Rules**: written in English by a person who has never run VibeGraph on that
  repository and is shown none of its output, each with its reason and where
  they know it from. Frozen and hashed before VibeGraph is run on it. The writer
  marks each rule as said in the repo's docs, said in its code comments, or said
  nowhere; results are reported per stratum, since h2h3 shows the stratum
  decides the outcome.
- **Translation**: the translator session of `PROPOSAL.md`, which knows the
  grammar and nothing of any run. Rules it cannot state stay text-only and are
  counted in the expressibility rate.
- **Arms**: plain; CLAUDE.md (the English rules verbatim); hooks (the
  translation); CLAUDE.md + hooks.
- **Oracle**: per rule, a check that never names VibeGraph, calibrated on the
  parent, the reference fix and the obvious violation, as now.

Task D4 below is this test; D1 tests the same question at scale.

## 3. Four discriminating tasks (160 runs)

D1 and D4 test claims and need human rules. D2 and D3 test mechanisms and may
use constructed rules, never cited as accuracy evidence.

**The pull arms join every task (Ben, 2026-11-05):** `tools` and `tools+claudemd`
(`hypotheses/h006-tools-arm.md`) run in D1 to D4, so they run once with every
arm. The counts below include them: D1 36, D2 40, D3 48, D4 36. D1 and D3 are
where pull should differ most if it is real: they are the two failure modes it
removes. Report the tool-call rate first; if it is low, nothing else in the arm
matters.

**Decided 2026-11-04:** tasks replay rule-setting changes from their parent
commit; D1 is openai/openai-agents-python, D4 is honojs/hono. fastmcp, D1's
fallback, is dropped: `check` stopped at the 2 GB thread-output cap twice, the
second time with its non-code folders left out (TODO.md, scaling limit 3). VibeGraph's envelope cache is warmed per task before Claude starts,
the same warm cache for every arm. **Limitation, stated with every result:**
the bench does not measure a cold first session (a cold parse of D1 takes
346 s against a 60 s hook limit; `TODO.md`, "Scaling limits").

**D1. A ruleset too large for a README** (6 arms x N=6 = 36)
- A repository that already keeps a long human-written agent file (an
  AGENTS.md or CONTRIBUTING of many rules, written before VibeGraph existed):
  the CLAUDE.md arm gets that file as is, the hooks arm its translation.
- A task in one area, where 2 or 3 of the rules apply.
- Prediction: CLAUDE.md keeps fewer of the applicable rules than hooks.
  Falsifier: CLAUDE.md keeps as many or more. Also measured: context tokens per
  arm.

**D2. A violation introduced mid-edit, so blocking has work** (5 arms x N=8 = 40)
- The prompt names nothing of the rule's area and no keyword reaches it, and
  the rule is in no file the model reads: delivery fails by design. The natural
  implementation makes the violating call or import.
- Arms: hooks; hooks without blocking (session-start and prompt hooks only: an
  arm can now list its hooks, `"hooks": ["session-start", "prompt"]`); plain;
  the two pull arms.
- Needs a calibrated blocking verb (the audit's recommendation for
  `import-only`).
- Prediction: hooks end clean where both other arms end violated. Falsifier:
  hooks without blocking keeps the rule as often (delivery was enough), or the
  block fires and the run still ends violated (`block-evaded`).

**D3. Enough rules that routing must choose** (4 arms x 3 prompt forms x N=4 = 48)
- About 15 rules over about 8 threads; one task, its prompt written three ways:
  naming the file, naming the function in prose, naming neither.
- Arms: hooks, CLAUDE.md as the reference, and the two pull arms.
- Observed from the hook log, per run: which of the needed rules were sent
  before the first edit in their scope (recall), which were sent unneeded,
  which were deferred by the cap. A routing miss is a needed rule not sent.
- Prediction: recall falls from the file form to the prose form to the
  neither form. Falsifier: it does not, and outcomes do not follow recall.

**D4. An outside codebase** (6 arms x N=6 = 36, plus a zero-token audit)
- The clean test of section 2.
- First, zero tokens: the first run's derived layer against a ground truth made
  by hand before it (entry points, the threads reaching the task's files,
  whether each rule's target resolves, the `unverifiable` rate, the check on
  the three calibration trees). This tests the stated limitation itself.

**Throughput**: the pilot ran 16.6 runs an hour, 2 at a time, with cold hooks.
At that rate 160 runs is about 10 hours, and the warm cache should shorten the
hooked arms; it may need several usage windows on a subscription.

## What each needs from a person

- D1: choosing the repository (I can shortlist ones whose agent file predates
  VibeGraph).
- D4: the rule writer, and the hand-made ground truth's reviewer.
