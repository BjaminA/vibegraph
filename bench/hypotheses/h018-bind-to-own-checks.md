# h018-bind-to-own-checks

- **Status**: proposed (pre-registered 2026-11-20, before any data is read)
- **Runs that showed it**: none yet. Follows h017 (falsified), whose judges proposed this route four times.
- **Category**: a product question.
- **Layer**: Verbs and gate (the `command` kind), delivered by the hooks.

## The claim

Most rules people write are about behaviour (h017: 164 of 180 "no check" answers were right), and no static check reads behaviour. But many projects already have a test or a script that does. Bind the English rule to that test with the `command` kind: the stop hook runs it, and a failure names the rule it guards and why. That reaches behaviour rules through code the project already runs.

It is worth building only if (A) enough rules have such a test, and (B) the test actually fails when the rule is broken, fast enough for a hook.

## Mechanism

`command` (`src/server/command_check.ts`) runs a project's own command at the stop hook or with `check --commands`, only for a rule a person stated. Its verdict is the command's exit code. A rule bound to the test that covers it gives the hook something to block on, for a rule no static verb can state.

## Test A: how many rules could be bound (zero tokens)

**Input:** the four reference lists' "Enforced by" column (`bench/outside/invariants/*.md`), written when the lists were built by searching each tree for what enforces each rule. Reported for all 262 rules, and for the 199 of h016 and h017 apart.

**Bindable:** the column names a test (a test file, a test function, a test directory) or a check the project runs (a CI job or workflow, a pre-commit hook, a make/just/npm target, a script). Not bindable: a runtime check inside the code itself, a type system, review, or nothing. The classification is a fixed rule over the column's text (`bench/bindable.py`), and every line it cannot classify is listed for a hand reading, which is reported apart.

**Prediction:** 20 to 40% bindable.

## Test B: does the bound test catch a break (sandboxed, a few tokens)

**Repositories:** hono and openai-agents-python, the two with a bench image whose toolchain can run their tests (`vgbench-hono:d4`, `vgbench-d1-openai-agents`). fastmcp has none: it is out of test B, and that is said beside every number.

**Sample:** up to 12 bindable rules, drawn at random (seed 18) across the two, each with the single test file or command that Enforced-by names.

**Per rule, in the sandbox only** (a repository's code never runs on the host):
1. **Green first:** the bound command, scoped to its one test file, passes on the pinned tree. A rule whose command does not pass there is reported apart, never counted as a catch.
2. **The break:** a fresh agent sees the rule and the code it governs, **never the test**, and writes the smallest change that breaks the rule's main case. It writes a patch and runs nothing.
3. **Red after:** the same command on the patched tree. **Caught** = it fails.
4. **Time:** the command's wall time on the green run.

**Prediction:** 9 or more of 12 caught; median command time under 60 s.

## The bar and the falsifier

The route is worth building if **A is at least 20%** and **B catches at least 75%**, with a **median command time of 120 s or less** (the stop hook allows 180 s).

**Falsified** if A is under 10%, or B catches under 50%.

## Test A: result (2026-11-20, `bench/bindable.py`, `bench/results/h018/bindable.json`)

**Deviation, recorded:** the pre-registered pattern rule read the column's text and ignored the builders' own leading label. It counted "none (`tests/test_run_serial_tests.py` tests the runner's discovery, not the convention)" as a test, and left 71 lines unclassified, most of them `unknown`. After reading a sample, the count was taken by the label instead: `test` and `CI` are bindable, a partial one (`test (partial …`, `partial`, `lint, partial`) is counted apart, `none`, `unknown` and `config` are not. Both counts are printed; the label count is the result.

| | rules | bindable | partial | not |
|---|---|---|---|---|
| all four lists | 262 | **94 (35.9%)** | 20 | 148 |
| the 199 (h016, h017) | 199 | **71 (35.7%)** | 13 | 115 |
| openai-agents-python | 81 | 24 | 4 | |
| pydantic-ai | 63 | 23 | 7 | |
| fastmcp | 81 | 23 | 6 | |
| hono | 37 | 24 | 3 | |

The pattern rule, for the record: 119 of 262 (45.4%).

**Read:** above the bar (20%), inside the prediction (20 to 40%). About a third of the rules people write already have a test that enforces them, by the list builders' reading. Some entries say `test (likely: …)`: the builder's guess, not a confirmed test; test B checks that directly.

## Test B: deviations, recorded before any red run (2026-11-20)

- **The harness's first green runs all failed for its own reasons.** hono: vitest writes a temporary file beside its config, which was mounted read-only; the config now goes into the tree, as the D4 oracle does. The borrowed config also covered only `*.test.ts`; h018 uses its own copy that adds `*.test.tsx` (`bench/h018_vitest.config.mjs`, changed before any green run).
- **"Green must pass" became "a test that passed green fails red".** openai-agents' contract test reads the installed package's metadata, which running from `src` lacks: 7 of 117 tests fail on the untouched tree for that reason, and 110 pass. One test of I71's file fails on the untouched tree too (82 pass). Requiring the whole file to pass would discard these rules for an environment fact. So, the standard mutation-testing rule: **caught** = at least one test that passed on the green run fails on the red run. Per-test statuses are recorded (pytest `-rA`, vitest's JSON reporter). Counts under the strict rule (whole file green, then red) are reported beside.
- **Green, per rule:** runnable 9: hono I09, I32, I33, I22, I08, I35 (every test passes, 14 to 63 tests, about 1 s each); openai-agents I10 and I11 (110 pass), I71 (82 pass). Not runnable here, reported apart, never counted: hono I21 (its `.tsx` test collects nothing in this harness), hono I23 (the named file is a shared case file, not a test that runs alone), openai-agents I57 (its one test is skipped in this image).

## Test B: result (2026-11-20, `bench/bind_catch.py`, `bench/results/h018/runs.json`, patches in `bench/results/h018/patches/`)

The breaks were written by two fresh agents that never opened a test (hono: 8 rules, openai-agents: 4); every patch applied. One more environment check after the red runs had been seen: the image has no `hatchling`, so the package cannot be installed offline to give the contract test its metadata.

| rule | bound test | tests passing green | after the break | |
|---|---|---|---|---|
| hono I09 proxy strips hop-by-hop headers | `src/helper/proxy/index.test.ts` | 14 | 1 now fails | **caught** |
| hono I32 Suspense regex across newlines | `src/helper/streaming/sse.test.tsx` | 23 | 3 now fail | **caught** |
| hono I33 Content-Type carried on a rebuilt body | `src/request.test.ts` | 51 | 4 now fail | **caught** |
| hono I22 If-None-Match as quoted tags | `src/middleware/etag/index.test.ts` | 26 | 4 now fail | **caught** |
| hono I08 unsafe `cx()` class names dropped | `src/helper/css/index.test.tsx` | 63 | 1 now fails | **caught** |
| hono I35 `mount()` throws on a repeated parameter | `src/middleware/mount/index.test.ts` | 51 | 5 now fail | **caught** (the throw lives in `src/utils/mount.ts`, where the agent broke it) |
| openai-agents I71 the worker never swallows an external cancel | `tests/mcp/test_mcp_server_manager.py` | 82 | none fails | **missed** |
| openai-agents I10 constructor field order | `tests/test_released_api_contract.py` | 110 | the same 7 fail as before | **inconclusive**: the contract checks are the 7 that fail for want of package metadata |
| openai-agents I11 `__all__` membership | the same file | 110 | the same 7 | **inconclusive**, the same reason |
| hono I21, hono I23, openai-agents I57 | | – | – | not runnable here (above) |

**Catch rate:**
- of the decisive cases: **6 of 7 (86%)**;
- of every runnable rule, inconclusive counted as missed: 6 of 9 (67%);
- under the pre-registered strict rule (the whole file green first): 6 of 6 (100%; only hono qualifies).

**Time:** hono about 1 s per test file, openai-agents 4 to 5 s. Median far under the 120 s bar.

**Against the bar:** A 35.9% (bar 20%). B 86% of decisive cases (bar 75%), 67% if the inconclusive ones are counted as misses. Median time about 1 s (bar 120 s). **By the decisive count the route clears the bar; by the harshest count it sits between the bar and the falsifier (50%).** Not falsified either way.

**What the result rests on, said plainly:**
- **Small and uneven.** 7 decisive cases, 6 of them hono. hono's tests sit beside the code, and its rules came from fix commits that added a test, so a break that undoes a fix is what those tests were written to catch. On openai-agents, the one decisive case was missed.
- **"Has a test" came from the list builders' reading.** Test A trusts their label; a person or a tool finding the test is a separate step, not measured here.
- **What it does show:** where a project has a test beside a rule, binding the rule to it gives the hook a real check, in seconds, for behaviour no static verb reads.

## What follows

- **Worth building:** a skill or `rules` step that, for a stated rule, finds the test that enforces it and proposes the `command` binding, tested on its own precision as h017 was.
- **Falsified:** the route is closed, and the honest claim is the small one: VibeGraph checks the few structural rules (imports, keys, generated files) and delivers the rest as text.
