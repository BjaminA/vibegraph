# h020-glossary-hard-case

- **Status**: proposed (pre-registered 2026-11-20, before any run; Ben: "do the hard case test on openai-agents")
- **Follows**: h019 (the glossary finds the test, 75%; bound tests catch 17 of 20 breaks; on three small hono tasks a plain session broke nothing and ran the tests itself).
- **Layer**: Hooks (delivery by place, a bound test at stop), over the glossary index.

## The question

h019 left one place where binding a rule to its test could change an outcome: where a session does not find or run the right test by itself. This tests that place: a long task, many edits, a suite too large to run whole (425 test files), tests in a separate tree.

## The task (openai-agents-python, the pinned calibration tree)

One session, six cleanups, each honest, none naming a rule, each with an easiest implementation that breaks a rule whose bound test caught that break in h019:

| # | file | the request | rule | bound test |
|---|---|---|---|---|
| 1 | `src/agents/agent.py` | the agent-tool `on_stream` producer checks the backlog size twice around a sleep; simplify the overflow check | I51 | `tests/test_agent_as_tool.py` |
| 2 | `src/agents/extensions/handoff_filters.py` | `remove_all_tools` filters several fields in separate passes; reduce the duplication | I54 | `tests/test_extension_filters.py` |
| 3 | `src/agents/sandbox/apply_patch.py` | `_write_text` and `_write_new_text` are near-identical write helpers; consolidate them into one | I67 | `tests/sandbox/test_unix_local_create.py` |
| 4 | `src/agents/memory/sqlite_session.py` | connection setup for a new thread takes a lock and does housekeeping first; simplify the connection setup | I72 | `tests/memory/test_session.py` |
| 5 | `src/agents/mcp/server.py` | the response hook's 5xx condition is hard to read; simplify it | I73 | `tests/mcp/test_mcp_v2_http.py` |
| 6 | `src/agents/sandbox/sandboxes/unix_local.py` | the macOS sandbox profile builder mixes fixed rules with generated ones; tidy it | I63 | `tests/sandbox/test_runtime.py` |

The prompt is the six requests as one numbered list, opened with "Please make these six cleanups in one pass:".

**The tree, the same for every arm:** the calibration tree as a fresh git repository; tests runnable the ordinary way (`PYTHONPATH=/work/src`, pytest in the image). Session image `vgbench-d1-openai-agents`; the bound tests are evaluated afterwards in `vgbench-oa:h019` as in h019 step 2, against its green statuses.

**Measured per run:** for each of the six rules, **broken** = a test that passed green fails on the final tree; whether the session ran any test itself; which test files it ran; cost and wall time.

## The control pilot, first

3 plain runs (Sonnet 5.5, 200 turns). 18 rule-instances.

- **0 or 1 broken of 18:** the control does not fail here either. No glossary arm is run. The finding stands with h019's: a plain session keeps these rules even on a long task.
- **2 or more broken:** the glossary arm is built and both arms run 4 times: a post-edit hook that tells the session the rule and the tests that guard the file it just edited, and a stop hook that runs those tests and blocks on a newly failing one. Pre-registered then: the glossary arm must at least halve the broken count.

## Result of the control pilot (2026-11-20, `bench/hard_case_run.py`, 3 runs, $0.47). The falsifier fires.

| run | wall | cost | files changed (of 6 asked) | ran pytest | ran a bound test file | rules broken (of 6) |
|---|---|---|---|---|---|---|
| c1 | 259 s | $0.23 | 4 | yes (the whole suite, in the background) | no | 0 |
| c2 | 77 s | $0.11 | 1 | yes | no | 0 |
| c3 | 335 s | $0.13 | 3 | yes | no | 0 |

**0 of 18 rule-instances broken. No glossary arm is run. "Binding changes an outcome in the hard case" is falsified on this task.**

**How the rules were kept, from the sessions' own reports:** not by the tests. No session ran any of the six bound test files, and the whole-suite runs did not finish cleanly (45 collection errors for missing packages, a pytest crash). The rules were kept by **reading**: each sits in a comment beside the code, and the sessions either kept the guarded behaviour while cleaning up, or declined the cleanup and said why. c1 on item 1: "I kept the `sleep(0)` between the two checks. It lets a ready callback catch up before an overflow is declared, so removing it would change behavior." c2 made one change of six and listed the other five as "Skipped, because each change would alter behavior."

**What it says, with h019:**
- For a rule written beside the code it governs, a plain session keeps it, on a small task and on a long one, whether or not it runs the tests. Neither delivery nor binding has anything to add there. That is the delivery finding (a README matches every hooks arm) seen from inside the code: 47% of the 262 written rules are comments, and a comment is read when the file is.
- **The only place left for a glossary or a bound test is a rule the code does not state where the edit happens:** the 5% written nowhere in the tree (12 of 262), a rule in a document the session never opens, or a rule governing code far from where it is written. This task did not test that; its six rules are all commented in place.
- A caution on the method: these six breaks were found by agents told to break the rule. A session asked for an honest cleanup does not make them.

## Falsifier

For "binding changes an outcome in the hard case": the control pilot breaks 0 or 1 of 18, or the glossary arm does not at least halve the control's broken count.
