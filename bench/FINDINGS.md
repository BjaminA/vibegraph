# What the bench has established

Advisor-facing. Each claim names the experiments behind it; the hypothesis
files hold the numbers. Newest first within each section.

## The convergence (2026-11-19, Ben)

Five experiments, each designed to test something else, reached the same
conclusion independently:

| experiment | what it tested | what it found |
|---|---|---|
| delivery (h2h3, h2h4, the D1 re-run) | does VibeGraph's delivery beat a README | rules delivered in any form hold; no VibeGraph arm beat a README (D1: hooks 10 of 16, README 11 of 16) |
| h013 | does anchoring a rule to its place in the code help | only when the control can fail, under a narrow conjunction (a generic rule, a name in dozens of modules, 19 competing rules, a long task); elsewhere delivery suffices |
| h028 (2026-12-02) | is it the anchor or the channel | the anchor: one line naming the place, added by hand to the context file, took the obligation's breaks from 6 of 16 to 0 of 16; hooks with the anchor 0 of 15. The pointer helps; the channel adds nothing |
| h014 | can Claude find the rules people wrote, with no person | a median of 1 of 37; precise when it looks, and it looks at very little |
| h016 test 1 | do written rules sit on structure the IR knows | 7 of 199 (3.5%), all import or key rules |
| h016 test 2 | do rules derived from structure catch mistakes | 0 of 8 over a year of two applications; they drift on deliberate change |

**The conclusion:** VibeGraph computes structure. The value in a rule is
intent: someone decided it must hold. Intent cannot be computed, and the
structure alone does not reveal it.

**The frame the product is built on from now on:** a person states intent;
VibeGraph says whether it can be checked, writes the check, and says whether
the code already breaks it and where. The last part needs no model judgement
and is what a README cannot do. h017 tests this route.

**What it unblocks:** enforcement. D2 could never test blocking, because no real
task had a rule with a check. Translation produces rules with checks by
construction, so whether blocking changes outcomes becomes answerable.

## Enforcement, first field evidence (2026-11-28, a private field project)

Thirteen rules a person ratified there, on 0.58.2, run by that project's own
session from a handover; counts only are recorded here. Not a bench arm: one
project, one model session judging, no control.

| part | question | result |
|---|---|---|
| A | can the rules be decided today | 12 pass, 0 violated, 1 unverifiable (4 partly read files, none TypeScript); cold 29 s, warm 4 s |
| B | replay of the commits that touched what each rule guards (122 of 123 across two years) | **8 commits carried a block; 10 blocks; 8 judged a catch, 2 a false block**; 1 to 51 s a commit, median 17 s |
| C | one deliberate break and one correct change per rule | **13 of 13 breaks read violated and named the file; 0 read pass**; 12 of 13 correct changes pass (the 13th is the rule that is unverifiable at rest) |

What the catches are: four rules. Each offender was later removed by the
project itself, twice within one and three commits, once by a commit whose
message names the production failure the rule's reason describes.

What the false blocks are: both an allow-list that names the files that
existed when the rule was written (a new backend package; a new store beside
an allowed one). This is the "code written tomorrow" problem of h022, and it
shows up in a check's allow-list, not in routing.

**Read it with these limits:**
- **The rules postdate every catch.** They were ratified in the last weeks;
  the commits are months older. A rule written after an incident will catch
  that incident in a replay. So B shows the check sees the mistake at the
  commit that introduced it, and how often it blocks correct work (2 of 10).
  It does not show the rule would have existed in time, and it is not a live
  block changing an outcome.
- Catch or false block was judged by one model session on that project.
- Two of the eight catches are one bulk import of an older codebase.
- One rule was never decided at any of its 30 commits.

**A defect it found, severity one:** two import rules pass today while a
fully read file outside both allow-lists loads both packages, through
`({ a } = await import("pkg"))` and `createRequire(…)("pkg")`. The reader took
neither for an import. Every release up to 0.58.2. Fixed in PR #41, not yet
released; C's 13 of 13 did not see it because each break used the plain form.

**What it changes:** enforcement has its first evidence, with the first
false-block rate (2 of 10, one cause). The next test that would count is a
live one: rules stated before the work, a session that makes the mistake, a
block, and the outcome with and without it.

## Where written rules attach to structure (h022 step 0, 2026-11-28)

The question: can a rule be routed by the KIND of code it is about, so that
code written tomorrow falls under it? A census of 212 written rules (the 199
above plus a field project's 13 ratified rules), two independent judges,
neither shown the hypothesis.

- 44 of 212 are about a kind of code AND both judges name the same IR fact
  for it (they agree yes or no on 206 of 212). The pre-registered stop rule
  (fewer than 10) did not fire.
- What the 44 are: tests 25, a named family of modules 11, the public API 4,
  runs in the browser 2, uses a model API 1, an MCP tool 1. **A route
  handler: 0. A call of any effect kind (HTTP, database, file): 0.**
- The design was built around routes and effects ("API endpoints use gRPC").
  No written rule has that shape. On kinds the IR stamps with no person's
  help, about product code, the count is 4 of 212, three of them in the
  field project. The threshold passed on kinds the design was not built
  around; it was not moved afterwards.
- The family-of-modules kind (11) needs a person to ratify architecture
  groups first; none of the three public repositories has any. It is the
  same shape as the region rules tried on the field project (2026-11-20):
  the strongest sign so far that stated intent attaches to families of
  modules a project names itself, not to kinds the IR computes.

**What it changes:** the route and effect kinds are not built. That left two
candidates: a tests kind (25 rules) and a scope by a family of modules (11).

**Step 1, the same day, zero tokens (file lists of the three repositories):
a folder scope already reaches both.** The 25 tests rules are all in the two
repositories where 98% and 99.8% of test files sit in a tests folder; the one
repository with tests beside the source (hono, 152 of 160) has no rule about
tests. Each named family sits under one to three parent folders, where a new
member is also written (9 of 11 rules; 2 name a family with no shared
parent). **No supported case where a kind reaches code a folder scope
cannot. h022 is closed, nothing built.** Limit: three libraries with a
conventional layout; a monorepo of services is the layout where a kind could
matter, and none is in the corpus.

**Deviations:** model judges (four runs, about 165,000 tokens each), so not
zero tokens as the hypothesis said; two judges, not one; the field project's
rules read read-only and recorded as counts only.

## Expressibility: the product ceiling (tracked from 2026-11-19)

The fraction of rules people state that VibeGraph's verbs can express. Every
measurement goes here, with its method, because the methods differ.

| date | rules | expressible | method | caveat |
|---|---|---|---|---|
| 2026-11-20 | 199 (the same three repositories) | **2 faithful (1.0%)**; 16 more partial (8.0%); at most 34 (17%) with any checkable part | h017: Claude translated each stated rule with `/vibegraph-translate`; six fresh judges marked each check faithful, partial or wrong, and each "no" agree or disagree | the translation was shallow (no per-rule code search), so precision is a floor; the ceiling (17%) is set by the rules, mostly behaviour, not by the translator |
| 2026-11-19 | 199 (openai-agents-python 81, fastmcp 81, hono 37) | 7 (3.5%) | h016 test 1: the harvest matcher ties the rule's text to an IR fact at a structural point; a judge confirmed 7 of the 30 matches | a lower bound on expressibility, not a measure of it: a rule can be expressible without its subject named in a way the matcher knows |
| before 2026-11-05 | 36 (this repository) | 4 (11%) | invariants translated by hand into checks | all four were import rules |

**Another route past the ceiling (h018, 2026-11-20): bind a rule to the project's own test.** 94 of 262 written rules (35.9%) already name a test that enforces them. On a sample, the bound test caught a deliberate break in 6 of 7 decisive cases (all six on hono, about 1 s each; the one openai-agents case was missed; 2 more could not be decided in the sandbox). That reaches behaviour rules, which no static check does. It rests on few cases, mostly one repository.

**The rule glossary (h019, 2026-11-20): rule + governed code + the test that guards it.**
- The index finds the labelled test for 44 of 59 rules (75%), a median of 4 candidates, zero tokens.
- Bound tests caught 17 of 20 decisive breaks across two repositories (hono 6 of 6, openai-agents-python 11 of 14), under 10 s each.
- But on three small tempting tasks, plain Claude broke the rule 0 of 6 times, and ran the tests itself in 5: where tests are easy to run, binding adds nothing a session does not already do. Its value, if any, is where a session cannot find or run the right test by itself; that is untested.

**The hard case (h020, 2026-11-20): falsified.** One long openai-agents-python session, six cleanups whose easiest implementations each break a bound rule, 425 test files: plain Claude broke 0 of 18 rule-instances in 3 runs, without running any of the guarding tests. It kept the rules by reading the comments beside the code. For a rule written where the edit happens, neither delivery nor a bound test adds anything. What is left for the glossary is a rule the code does not state at the edit site (written nowhere, or far away): about 5% of written rules, untested.

h017 measured it directly, by translation, on the same 199 rules (the first row). Its precision bar (70%) and effort bar (1 edit or reject per accepted rule) both failed: 11% and 3.75.
