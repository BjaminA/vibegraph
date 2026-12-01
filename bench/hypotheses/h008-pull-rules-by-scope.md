# h008-pull-rules-by-scope

- **Status**: accepted (2026-11-08, paired D3 rerun; regression task still to build)
- **Runs that showed it**: sweep 20261106-225745-d1-d3: d3-neither.tools.0, .2, .3 and d3-function.tools.0 each called `vibegraph_rules` with `src/click/core.py` and got "No stated rule anchors to src/click/core.py."; three of the four broke a judged rule (d3-neither)
- **Category** (`bench/taxonomy.md`): `routing-miss`, pull form. The query is the prompt. The rule's scope did match the query (c7 names `src/click/core.py` outright; c1 to c12 name its folder); the router never read the scope. The definition's "did not match" is stretched by that one point, said here rather than promoting `delivery-miss`, whose pull form is a call that errored or timed out, not one whose routing chose nothing.
- **Layer**: Hooks (routing), in its pull twin `scripts/cli/pull.mjs`. The structure below it is thin too (no thread walks core.py, see "Second cause" below), but a rule scoped by file name needs no thread to say it applies to that file: routing a file-scoped rule only through threads is the defect, whatever the thread layer holds.

## Mechanism

`rules()` in `scripts/cli/pull.mjs` finds rules only through the threads `routed()` matches on the query, so when no thread walks the named file (0 of 666 threads reach `src/click/core.py`) it returns "No stated rule anchors" even for a rule whose `scope.files` names that file.

## Adjacency

- **Parity with push (h006).** The push arms get these rules at session-start: the orientation lists every stated rule (id, kind, text cut at 240 characters, check verbs). The prompt hook routes by thread exactly as pull does, so for this query it would send nothing either. The fix therefore returns, for a rule reached only by its scope, the orientation line and nothing else: the line push already delivers, so the tools arm still receives no content the hooks arm does not. One new note line says why ("no thread VibeGraph traced goes through it"), allowed in `test:pull` like the existing navigation line.
- **Only the no-thread branch changes.** When a thread matches on a file, the thread walks the file and `routeConstraints` already gives it every rule whose scope names the file or its folder, so the thread path is untouched, byte for byte.
- **Scope matching** is `statedScopeFiles` (`constraint_store.ts`): a path equal to a `scope.files` entry, or under one ending in `/`, or any `scope.all` rule. The same predicate the `files`-scoped verbs read. A bare `core.py` does not match `src/click/core.py`: stated, not widened.
- **The prompt hook has the same gap** and is not changed: in the push arms session-start covers it, and changing `hooks.mjs` would change the hooks arm too. A separate hypothesis if a push run ever shows it.
- **Enforcement** (post-edit, stop) untouched. Tool descriptions untouched (the rule for this arm).
- **Flag**: `VG_PULL_SCOPE=0` restores the old behaviour.

## Prediction

- Target: in D3 tools runs that call `vibegraph_rules` on a core.py path, the result names c1 to c12 and c7; d3-neither tools clean rises from 1/4 toward the README arm's 4/4 in the runs that call. d3-file tools (0 of 4 called) does not move: that is `never-asked`, untouched by this.
- Every other category: no rise. The tool-call rate should not move (descriptions are unchanged and the decision to call comes before any result).
- False-positive rate: not applicable (no check changed); the fp set is not built.

## Falsifier

Runs that call the rule tool on core.py and now receive the rules break them at the old rate (3 of 3): then delivery was never the binding constraint on D3 and the failures are `model-ignored`.

## Change

`scripts/cli/pull.mjs` `rules()`: the no-thread branch reads the rules' stated scope. Flag `VG_PULL_SCOPE` (default on). Pinned by `test:pull`. Image `vgbench:h008` built at the commit.

## Second cause, recorded, not built

No thread reaches `src/click/core.py` (0 of 666: 352 cli, 270 test, 44 public_api entry points), where Click's `Context` and `Command` live. Layer: Parse / link / extract (method calls on instances stay `dynamic`, so walks stop before core.py). Its own hypothesis when a run turns on it.

## Result

Paired rerun 20261108-173319 (image `vgbench:h008`, VibeGraph `7fbfcd12`, Sonnet
5.5, D3's three variants × tools, tools+claudemd × 4) against the same cells of
20261106-225745-d1-d3: 24 of 24 scored, 0 discarded.

| | baseline | h008 |
|---|---|---|
| tools runs that called `vibegraph_rules` | 7, every answer empty | 6, every answer the rules |
| ... of those, a judged rule broken | 3 (all d3-neither) | 0 |
| clean, tools: file / function / neither | 0/4, 4/4, 1/4 | 0/4, 4/4, 4/4 |
| clean, tools+claudemd | 4/4, 4/4, 4/4 | 4/4, 4/4, 4/4 |
| pull runs that called any tool | 13 of 24 | 11 of 24 |
| no call, rule broken (`never-asked`) | 4 (d3-file tools) | 4 (the same cell) |

- **Target** (`routing-miss`, pull form): 3 → 0. The falsifier did not fire: every
  run that received the rules kept them (6 of 6).
- **Every other category**: `never-asked` unchanged (d3-file's tools arm calls
  nothing in either sweep, and breaks the rules in both); tools+claudemd
  unchanged; the call rate within noise (13 → 11 of 24), as predicted for an
  unchanged description.
- **False-positive rate**: no check changed, so it cannot move; the fp set does
  not exist (h007's departure, stated again).
- **Read with care**: d3-neither's 1/4 → 4/4 is two things. The callers went 0/3 →
  2/2; the non-callers kept the rules in both sweeps (1/1, 2/2), and fewer runs
  called this time. And on d3-neither all three runs that got the empty answer
  broke a rule while all three that never called kept them: the empty answer
  may have read as "no rule applies here". n = 3; a hint, not a finding.

Decision: accepted, on the paired D3 rerun, with the fp-set departure above.

What is left on D3's pull arms is `never-asked` alone (d3-file, tools, 4 of 4
in both sweeps), which no delivery fix reaches.

## Regression task

`d4-cached-media-type` (hono, TypeScript): its one rule is scoped to exactly
`src/request.ts`, a behaviour rule with no check, and only two TEST threads
reach that file, which the tool's routing excludes for a non-test query. A
different repository, language and rule shape from D3. Zero tokens, on the
parent tree: `VG_PULL_SCOPE=0` answers "No stated rule anchors to
src/request.ts."; the fix answers with c1. The prompt names `HonoRequest`, not the file, so the fix reaches only a run
that asks by path.

Run 2026-11-09, tools arm, 4 runs each: sweep 20261109-134309 on the old image
(1 of 4 broke the rule) and 20261109-135341 on `vgbench:h008` (3 of 4; 6 runs
discarded on the 5-hour usage limit and resumed). **None of the eight called a
VibeGraph tool**, so the fix was never reached and the two images cannot
differ for a reason it caused; 1 against 3 is the model's own spread. D4
shows `never-asked`, not a regression. A regression task for h008 needs a
prompt that makes a pull run ask by path, and none in the corpus does yet.
