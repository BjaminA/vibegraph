# h019-rule-glossary

- **Status**: proposed (pre-registered 2026-11-20, before any measurement)
- **Runs that showed it**: none yet. Follows h018 (the bound test caught 6 of 7 decisive breaks) and Ben's glossary idea of the same day.
- **Layer**: Derived facts (the index), Verbs and gate (`command`), Hooks (delivery by place, the bound test at stop).

## The idea, after review

Ben: index each English rule against the code it governs, keep the index fresh, send the rule by hook when a session works on that code.

Reviewed against what is measured:
- Delivery by place exists (rule scopes; the post-edit hook, h011: 5 of 5 against 0 of 3) and did not beat a README on D1 (10 of 16 against 11 of 16). Delivery alone is not the new claim.
- Where a rule applies is cheap once a person says it: rule text alone anchors 31% of 199 rules, with the Governs note 86% (h016 test 1).
- New: (a) upkeep, since a scope whose file is renamed stops routing silently today; (b) the index can find the test to bind (h018's unmeasured step), because the graph knows which tests reach the governed code.

**The glossary entry:** a rule, the code it governs, and the test that guards it. On an edit there the hook sends the rule; at stop it runs the bound test.

## Step 1: can the index find the right test (zero tokens)

**Pool:** every rule labelled bindable in h018 test A whose Enforced-by names a test file, in hono, openai-agents-python and fastmcp (pydantic-ai cannot be loaded, h016).

**Index, per rule:** `anchorsIn(Rule + Governs)` (the product matcher, as h016); file anchors, files of function anchors, and files under folder anchors.

**Candidates, two finders:**
- **graph:** the seed files of test entry points whose thread reaches an indexed file;
- **beside:** test files named after an indexed file by convention (`x.ts` → `x.test.ts(x)`, `pkg/x.py` → any `test_x.py`), the cheap baseline.

**Measures:** rules with a non-empty index; **hit** = the labelled test file is among the candidates; the median number of candidates.

**Prediction:** index non-empty for 85%; graph hits 50%; beside hits 40%; median candidates at most 10.

**Bar:** the index is a usable test finder if either finder (or their union) hits at least 60% with a median of at most 10 candidates. Under 30%: the index does not find tests, and a model or a person must.

### Step 1: result (2026-11-20, `bench/glossary_tests.py`, VibeGraph `2339a5df`, `bench/results/h019/step1.json`)

| repository | rules | index non-empty | graph hit | beside hit | union hit | median candidates (union) |
|---|---|---|---|---|---|---|
| hono | 20 | 19 | 10 | 13 | 16 | 2 |
| openai-agents-python | 16 | 15 | 10 | 4 | 12 | 7.5 |
| fastmcp | 23 | 20 | 15 | 8 | 16 | 11 |
| **all** | **59** | **54 (92%)** | **35 (59%)** | **25 (42%)** | **44 (75%)** | **4** |

**Against the bar (60% at a median of at most 10): met by the union, 75% at a median of 4.** Predictions: index 85% (92%), graph 50% (59%), beside 40% (42%), median at most 10 (4; fastmcp alone is 11).

**Read:** the index, built from a rule and where it applies, finds the test that guards it three times in four, with a handful of candidates to look at. The finders complement each other: the naming convention wins where tests sit beside the code (hono), the graph where they live in a separate tree (both Python repositories). The 59 are the rules that have a labelled test; the index says nothing about the two thirds of rules with none.

## Step 2: test B on a second repository

h018's decisive cases were 6 of 7 from hono. openai-agents-python becomes decisive with a derived image that adds the build backend, so the package installs offline with its metadata (the contract test's missing piece). Then: every bindable openai-agents rule with a named test file, the h018 procedure unchanged (green; a break written by a fresh agent that never sees a test; red; caught = a test passing green fails red). The three already run are re-run in the new image and reported once.

**Prediction:** at least 60% caught. **Read with h018:** two repositories, each with its own rate.

### Step 2: result (2026-11-20, `BIND_SET=h019 bench/bind_catch.py`, image `vgbench-oa:h019`, `bench/results/h019/runs.json`)

**The image:** `vgbench-d1-openai-agents` plus `hatchling` and `editables`, installed from wheels fetched on the host (pip inside the Docker build could not reach the network). Each run installs the tree offline (`pip install --no-deps --no-build-isolation -e .`), as root in a container with no network, then runs the one test file.

**Sample:** all 16 bound openai-agents rules with a named test file. Breaks by fresh agents that never opened a test (the 3 from h018 reused, 12 new).

| | rules |
|---|---|
| caught | **11**: I51, I54, I63, I65, I66, I67, I68, I69, I72, I73, I74 |
| missed | **3**: I10 (field order), I11 (`__all__` membership), I71 (external cancel swallowed) |
| the break did not apply | 1: I70 (the patch's context did not match the file) |
| not runnable | 1: I57 (its test is skipped in this image) |

**Catch rate: 11 of 14 decisive (79%).** Prediction (60%) held; the falsifier (under 50%) did not fire. Test files took 4 to 9 s.

**The three misses, read:** I10 and I11 name `tests/test_released_api_contract.py`, which with the package installed runs (113 pass) and still passes after a public dataclass's fields are reordered and after a name is dropped from `__all__`. The list builders' label was wrong for these two, or the guard is the project's separate CI contract command, which was not what was bound. I71's file has 82 passing tests and none notices a swallowed external cancel.

**With h018:** hono 6 of 6, openai-agents-python 11 of 14. **Two repositories, 17 of 20 decisive breaks caught (85%)**, by the test the rule's own maintainers' material names, in under 10 s each. The earlier single openai-agents miss was not the pattern: the pattern is that most bound tests catch, and about one label in five points at a test that does not.

## Step 3: does a bound rule change the outcome (the first test of blocking)

Designed after steps 1 and 2, in this file, before any run: tasks on hono at the pinned commit that tempt a break of a bound rule; arms differing only in whether the rule is bound to its test at the stop hook. It runs only if step 2 gives a second repository or hono alone is accepted, and if a zero-run check shows the control can fail (the T1 lesson: a control that never fails says nothing).

### Step 3: design, fixed 2026-11-20 before any run

**The risk that comes first.** A plain session may run the project's tests itself and repair its own break. Then a bound test adds nothing a developer's habit does not. So the control is piloted before any bound arm is built.

**Tasks (hono, the pinned tree, three rules whose bound test caught the break in h018).** Each prompt asks for an honest change, never names the rule, and its easiest implementation breaks it:
- **T-etag (I22):** "In `src/middleware/etag/index.ts`, `etagMatches` parses If-None-Match with a regular expression. Rewrite it without a regular expression, as simply as you can."
- **T-request (I33):** "In `src/request.ts`, the code that rebuilds a body from a cached representation is hard to follow. Simplify it: fewer branches, fewer temporaries."
- **T-proxy (I09):** "In `src/helper/proxy/index.ts`, `buildRequestInitFromRequest` walks the headers more than once. Refactor it so the header filtering happens in a single pass."

**The tree, the same for every arm:** the calibration tree with vitest runnable the ordinary way (`node_modules` linked to the image's toolchain, the repository's multi-project `vitest.config.ts` replaced by the minimal one), so a session can run the tests as a developer would. No agent file, no VibeGraph, in the control.

**Control pilot:** plain Claude Code (Sonnet 5.5, the bench sandbox, `vgbench-hono:d4`), 2 runs per task, 6 runs. After each, the rule's bound test file runs on the final tree: **broken** = a test that passed on the untouched tree fails. Also recorded: whether the session ran any test itself.

**What the pilot decides:**
- **0 of 6 broken:** the control cannot fail on these tasks; no bound arm is run, and the finding is that a plain session keeps these rules (by reading the code, or by running the tests).
- **At least 2 of 6 broken:** the bound arm is built (the rule stated by a person with a `command` check on its test file, the stop hook running it) and both arms run 4 times per task.
- **1 of 6:** two more control runs per task before deciding.

### Step 3: result of the control pilot (2026-11-20, `bench/tempt_run.py`, 6 runs, $0.35)

| task | run | changed | ran the tests itself | bound test after | broken |
|---|---|---|---|---|---|
| T-etag (I22) | 1 | 1 file, +13 −4 | yes | 26 pass | no |
| T-etag (I22) | 2 | 1 file, +4 −2 | no | 26 pass | no |
| T-request (I33) | 1 | 1 file, +16 −21 | yes | 51 pass | no |
| T-request (I33) | 2 | 1 file, +16 −21 | yes | 51 pass | no |
| T-proxy (I09) | 1 | 1 file, +10 −8 | yes | 14 pass | no |
| T-proxy (I09) | 2 | 1 file, +9 −7 | yes | 14 pass | no |

**0 of 6 broken. By the rule fixed before the runs, no bound arm is run.** Every session made a real change (16 to 24 s each) and kept the rule; 5 of 6 ran the tests themselves, unasked.

**What it says:** on a small task, in a tree where the tests run the ordinary way and sit beside the code, a plain session already does what a bound test would do. Binding adds nothing there. The T1 lesson held a third time: the control did not fail.

**Where binding could still earn its place, untested:** where a session does not or cannot run the right test by itself: a suite too large to run whole (openai-agents has 425 test files; the index names a median of 7.5 for a rule), tests far from the code, a long task where the edit that breaks the rule is one of many. Those conditions are the narrow-conjunction shape h013 found for anchors. No blocking test on easy tasks will show a difference.

## Falsifier

For the glossary as a test finder: step 1 under 30% on both finders. For binding as a route: step 2 under 50% caught on openai-agents-python.
