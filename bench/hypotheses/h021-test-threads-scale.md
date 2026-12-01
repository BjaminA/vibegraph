# h021-test-threads-scale

- **Status**: proposed (measured 2026-11-20; the fix is not chosen, it is Ben's decision)
- **Category**: not a bench failure category. The product's scaling limit (`TODO.md`, "Scaling limits").
- **Layer**: Parse / link / extract (`extract_thread.py`: what a test's thread holds), with every reader of a thread adjacent.

## The cause, measured (zero tokens, on two warm envelope caches)

| | fastmcp | openai-agents-python |
|---|---|---|
| source files | 1,016 | 1,022 |
| threads | 8,302 | 9,295 |
| thread bytes in the cache | 6.84 GB | 2.64 GB |
| threads that are tests (1-in-8 sample) | 980 of 1,038 (94%) | 1,056 of 1,162 (91%) |
| share of bytes held by test threads | 99% | 96% |
| distinct steps in the sample, and their copies | 1,481 written 109,651 times (74 each) | 2,756 written 41,797 times (15 each) |
| thread size, median / largest | 83 KB / 3.7 MB | 31 KB / 8.6 MB |

**Mechanism:** every test function is an entry point, and `extract_thread.py` writes each one a full thread: every node it reaches with its label, preview and edges. A thousand tests that exercise one library core each store their own copy of that core. That is what passes the extractor's 2,048 MB output cap (fastmcp), fills Node's heap on load (the 6 GB dry run, h017), and makes one check take minutes.

**What a test's thread is read for:** `test_reach.ts` and `affected` read three fields of its step and seed nodes: `kind`, `file`, `irNodeId`. On openai-agents-python those are **2.3%** of the bytes of nodes and edges.

## Options

1. **Slim test threads (recommended to test first).** For an entry point of kind `test`, the extractor writes the seed, `filesReached`, and its step nodes with `id`, `kind`, `file`, `irNodeId` only: no labels, previews, edges, containers or externals. The thread is marked `slim: true`. Expected: thread bytes down by about 95% on both repositories.
2. **One thread per test file**, not per test function. Smaller gain (tests in a file share much), and it changes entry-point ids, which key skills, rule scopes and groups.
3. **Share sub-threads in the store.** The largest redesign; the envelope in memory would still expand them unless every reader changes.

## Adjacency of option 1 (what must hold before it ships)

- **No reader may pass on a slim thread's missing facts.** A check routed to a slim thread (`guards`, `not-in-loop`, `handles-failure` thread scope, `annotated`) must say it did not follow it, never pass. The contract for a slim thread says "a test: its reach only". The boundary attribution and the crossings skip it and say so.
- The thread JSON stays additive (`slim` is a new optional field); thread snapshots of fixtures with tests drift and are regenerated in their own commit.
- The thread view opens a test thread: it needs the full thread on demand (extract that one thread when opened), or says it is a reach-only view.
- Entry-point ids do not change, so skills, scopes and groups keep routing.
- Behind a named switch (`VG_TEST_THREADS=slim`) until measured: memory and time for `check` on both repositories, and `test_reach` / `affected` output identical to the full form.

## Result of option 1 (2026-11-20, branch `slim-test-threads` at `881509c4`, behind `VG_TEST_THREADS=slim`)

Measured on fastmcp (1,016 files, 8,302 threads, 7,815 of them tests), on this laptop:

| | full | slim |
|---|---|---|
| thread cache | 6.84 GB | **442 MB** (94% less) |
| cold `check`, one rule | stopped at the extractor's 2,048 MB output cap (TODO.md) | **completes: 6 min 50 s, 1.2 GB peak** |
| warm `check` | not reached | **4.3 s, 0.8 GB** |
| warm `constraints add --dry-run` | about 2.5 min, over 6 GB (h017) | **4.3 s, 0.8 GB** |
| "tested by" for the 475 non-test threads | 296,844 direct, 212,944 partial; digest `f9ea565539f89a27` | **the same counts and the same digest** |

**Against the prediction:** bytes under 0.5 GB (442 MB: held); a cold `check` completes (held); a warm dry run in seconds (held); "tested by" identical (held, on the whole of fastmcp). The falsifier did not fire.

**Not changed by slimming:** the cold run is still about 7 minutes, because the extractor still walks every test; it writes less, it does not walk less.

**What is pinned** (`test:slim-test-threads`, 6, on the fleet example): only test threads are slimmed and every other thread is byte-identical; "tested by" and "affected tests" identical; no stated rule's verdict differs; a thread-scoped check never runs on a slim thread (a pass says how many it left out, a rule whose every thread is slim is unverifiable); a slim thread's contract says it is one.

**Not yet aware of slim threads (why the switch stays off by default):**
- the viewer's own pipeline (`server.ts`) does not read the switch, so the GUI is unchanged and would show a slim thread, if given one, as a bare list;
- the stack facts count a tool's threads from thread nodes, so test threads stop counting there;
- the export writes a contract page per test thread; with the switch each says it is reach-only, but 7,815 such pages are still written;
- not measured on openai-agents-python or with the hooks.

## The readers and the second repository (2026-11-19, branch `slim-readers`, PR #37)

The three readers now know a slim thread: the export writes no page for one and says how many; the stack facts keep "calls not read" apart from "not called"; the viewer's pipeline reads the switch, and the page asks the server for the whole thread when a person opens a test. On the fleet example a full and a slim export differ in nothing but the test pages, the index and the README line.

**Found on the way, not about slim threads:** the server's on-demand extraction left every edge's `targetFile` absolute, so each cross-file call came back as an `external`. Fixed; pinned by `test:slim-viewer`.

Measured on openai-agents-python (1,030 Python files, commit `814de8b1c`), switch on, under a 12 GB cap. Raw files: `bench/results/h021/`.

| step | time | peak memory |
|---|---|---|
| cold `export` (never cached) | 615 s | 2.7 GB |
| cold `check` (writes the cache) | 380 s | 1.9 GB |
| warm `check`, two rules (one thread-scoped) | 31 s | 0.8 GB |
| thread cache | 511 MB (full: 2.64 GB) | |
| hook: session-start | 11.9 s | 0.9 GB |
| hook: first prompt | 58 s | 1.4 GB |
| hook: second prompt | 3.7 s | 0.8 GB |
| hook: post-edit, after an edit to `src/agents/__init__.py` | 96 s | 2.1 GB |
| hook: post-edit again | 9.8 s | 0.9 GB |
| hook: stop | 8.9 s | 0.8 GB |

Every step completed. The post-edit note named the 19 tests that reach the edited file: that comes from the slim threads. **Not measured:** the same steps with the switch off on this repository. **Read with care:** the edited file is a worst case (almost every thread walks it). A 96 s post-edit and a 58 s first prompt are still slow for a hook; slimming made them possible, not fast.

## The default (2026-11-19, branch `slim-default`, PR #38, Ben's decision to merge)

Slim unless `VG_TEST_THREADS=full`. All 377 node suites were run under it, and each red one again with `full`: 371 green, 5 moved by the flip, 1 caused by PR #37's on-demand fix (a test that had pinned the cut). **The sweep found a reader no review had:** `plan check` read a planned thread's steps from a slim thread and called the plan drifted; it now says unverified. Three suites whose subject is what a test's thread holds now build whole test threads. Twelve GUI specs green; one could not start here (its port was in use). Not run: the full Playwright catch-all.

## Prediction

With option 1: fastmcp's thread bytes from 6.84 GB to under 0.5 GB; a cold `check` no longer passes the 2,048 MB cap; a warm `constraints add --dry-run` in seconds, not 2.5 minutes. `Tested by` lines and `affected` byte-identical.

## Falsifier

Thread bytes fall by less than 80%, or `test_reach` / `affected` output changes, or any check passes on a slim thread where the full thread gave another verdict.
