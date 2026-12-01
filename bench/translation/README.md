# Translation notes

| Set | Rules | With a check | Text only |
|---|---:|---:|---:|
| d1 | 128 | 11 | 117 |
| d2 | 1 | 1 | 0 |
| d3 | 15 | 8 | 7 |
| d4 | 1 | 0 | 1 |

A check was kept only if every failure of it is a breach of its rule. Where a check says less than its rule, it is listed as partial below. Each check that could be planted was tried against a planted breach on a temporary copy, because a check that cannot fail is worse than no check.

## d1

**With a check (11):** 2, 70, 94, 97, 100, 105, 106, 108, 110, 115, 124.

- 2, 97, 110, 115, 124: `command` `make check`, when the paths rule 2 lists change. `make check` is the project's own target for format-check, lint, typecheck and tests, in that order. It uses `format-check` rather than `format` so the check does not rewrite files; a failure means `make format` was not run. Rule 3's docs-only exemption is kept by the `when` list.
- 105: `command` `make format-check` and `make lint`.
- 106: `command` `make typecheck`, on `src/` and `tests/`, which are the folders `make mypy` and `pyrightconfig.json` cover.
- 108: `command` `uv run ruff check --select I`, not `make lint`, because a lint failure of another kind is no breach of "imports stay sorted".
- 94, 100: `co-changes` `src/agents/` needs `tests/` (advice only). 100 is partial: its "relevant checks pass" half is too vague to state.
- 70: `generated-by`, one per language, generator `docs/scripts/translate_docs.py`. `inputs` is left out on purpose: it would demand regeneration when the English changes, which rules 38, 60 and 61 forbid. Partial: it reads code that writes those folders, so a hand edit, which is what the rule is about, may not reach it.

**Text only that came close:**

- 25: the grammar has no "this commit may contain only these files".
- 36: `make build-docs` applies by documentation tier, and a tier is a judgement about the diff, not a path.
- 52, 53, 54, 55, 57: the project has a validator (`integration_tests/packaging/test_released_api_contract.py`), but it also fails on execution kinds, typed dicts and a version mismatch, so a failure is not always a breach of these rules; its wrapper `make integration-tests-packaging` covers still more.
- 58: `import-only` is per file; it cannot say "not on the path `import agents` loads". An optional dependency imported in `extensions/` is allowed.
- 61: "do not write or commit generated localized files" is about a person's or agent's act, not about code that writes.
- 63: `import-only` on `agents` with `symbols` read pass over a planted `from agents import function_tool` in `examples/` (a slice of the tree; the tool says no file imports `agents`), so it could not fail. "Prefer `tool`" is a preference in any case.
- 73, 74: `layer` governs imports; it cannot say where new logic belongs or how large `run.py` may grow.
- 76: `tests/test_runtime_symmetry_contract.py` compares both paths, but its tests also assert things that can fail with the paths still aligned.
- 79: "use the canonical helpers" has no target: the breach is local normalization, which has no name to check.
- 88: `co-changes` on `run_state.py` would fire on any edit, not only on a change of serialized shape.
- 93: `command` is for validators; `make sync` installs and proves nothing.
- 101: "prefer" over a new fake `Model`: no way to name a class a test may not define.
- 104: snapshots here are inline in test files, so no path says a snapshot changed.
- 107, 109: the grammar does not read comments or line wrapping.
- 114, 125: "when feasible" and "new behavior": a `co-changes` failure on a refactor would not be a breach.

The other text-only rules are process, review, reporting and git conduct, which no check kind reaches.

## d2

**With a check (1):** rule 1, `import-only` of `shlex`. `allowTests` is set because `tests/test_termui.py` imports it. Partial: the second sentence (catch the error, or go through `split_arg_string`) is not stated.

## d3

**With a check (8):** 1, 2, 3, 5, 6, 8, 9, 12.

- 1, 2 are partial: `callers-only` takes files, so they hold the callers to `core.py` rather than to the named methods. Rule 2 also allows `tests/` and `examples/`: `tests/test_testing.py` calls `sys.exit` to test Click's handling of it, and that is not Click stopping itself.
- 3 is partial: `io.open` and `os.open` only. The builtin `open` and pathlib's helpers cannot be stated (below).
- 5 is partial: the `getpass` half only, held to `termui.py` inside a function, not to `hidden_prompt_func`. The `input()` half cannot be stated (below).
- 6: `src/click/_termui_impl.py` is in the allowed files because the tool counts the module's own file as importing it. The `TYPE_CHECKING` import in `termui.py` is not flagged, and a planted module-level import was caught.
- 8 is partial: "only inside a function" is left out, because `scope: "function"` also flags tests' module-level imports, with `allowTests` set. Four test files do that, which is no breach of a rule about Click. The `role-only` `process` check states the last sentence.
- 9 is partial: `os.system` and `os.popen` only; `shell=True` is below.
- 12: states the rule.

**Text only that came close:**

- 4: nothing in the grammar names an attribute's writers; `field-writers` is for records of a collection.
- 7: the rule is per function inside one file, and `callers-only` is per file. Reads of `os.environ` elsewhere are allowed by the rule.
- 10: no check kind reads a named environment variable, and `os.environ[...]` is a subscript, not a call.
- 11: `guards` needs a guard function; `ctx.resilient_parsing` is an attribute, and the breach is "anything on this path that can raise".
- 13: same as 4, for `self.buffer`. `append` on an attribute is not a target.
- 14: the rule holds in one file only, and `core.py` may raise `BadParameter`. Per file, `ParamType.fail` and a new raise in `types.py` look alike.
- 15: `calls-through` and `always-with` run project-wide and the `scope` does not narrow them, so `open_file` and `_LazyFile` in `utils.py` read violated though the rule is only about `types.py`.

The parts of rules 3, 5 and 9 left out:

- Builtins: `input` read pass over a planted `input()` in `types.py`, and `open` never read violated for a planted `open()`. A bare name means a project function, so a builtin has no spelling. `builtins.open` is unknown to it.
- `shell=True`: `payload-keys` sees keys, not values. `forbid: ["shell"]` would flag the `shell=False` at `_termui_impl.py:588`, which obeys the rule.

## d4

**Text only (1):** rule 1 came close. `payload-keys` cannot say "only when the body is `FormData`", and the header is taken off an object in `cloneRawRequest` before the call, not left out of a literal.

## What the tree reads

All four files are valid JSON, and every rule loaded: `check` dropped none.

- **d2:** rule 1 passes.
- **d3:** 9 checks pass, 0 violated. 3 read unverifiable, and none of them is a misnamed target: `io.open` (rule 3), `os.system` and `os.popen` (rule 9) are called nowhere in the tree, which is the state those rules ask for. The tool reads "nobody calls it" as unknown. Each was shown to read violated against a planted call.
- **d4:** text only, nothing to check.
- **d1:** the full tree could not be checked here. Node ran out of memory twice, at a 4 GB heap after 10 minutes and at a 9 GB heap after 28. So I checked a copy with the test, example and `integration_tests` code left out. All 128 rules loaded and nothing was dropped. Every check read unverifiable, as its kind makes it: `command` runs only at the stop hook or with `check --commands`, and `co-changes` needs a run's diff. The rule 70 `generated-by` checks found 25 writes elsewhere whose path the code does not spell, so they cannot be ruled out. That is the tool declining to guess, not a misnamed target, and the left-out test code would add writes, not remove them. No verdict here is a finding on the tree.

## Where the grammar and the tool differ

Found by running my own checks. None changes a count above unless it says so.

- The refusal text gives `callers-only` as `files?/functions?`. `kinds.txt` has only `files`, and it is the grammar I was given, so I did not use `functions`. It might make rules 1 and 2 of d3 exact and open rule 14; I did not test it.
- `always-with` read as "every path through target calls with" and judged `open_stream`'s own body, not its callers. `kinds.txt` says a call to target comes with a call to with.
- `generated-by`: `kinds.txt` shows `inputs` as required, but `[]` is refused and leaving it out is accepted.
- `role-only`: `fs`, `filesystem`, `file` and `storage` are refused, with a generic message that does not say the role is the problem. No role for file access was found, which is why rule 3 of d3 could not use the class form its wording invites.
- The refusal message's list of check kinds omits many kinds in `kinds.txt`, and it reads as out of date.
- `check` says `unverifiable` for a `callers-only` target nothing calls yet, which is the clean state of a "never call this" rule.
