# Where the rules come from, and what the code alone shows

All three rules are in `AGENTS.md` at the parent commit `9da8f49`, written by the repository's maintainers before this change (the file is 310 lines, 128 rules; see `all_rules.md`). `strip` takes out `AGENTS.md`, `CLAUDE.md`, `.agents/` and `PLANS.md` (the Codex ExecPlan guide `AGENTS.md` points to). There is no nested agent file, no `.cursor`, and no `.github/copilot-instructions.md` at the parent. A search of the stripped tree finds none of the three rules written anywhere else: no "behaviorally aligned", no release-timing sentence, no statement about `__all__` as a contract outside the release-contract section of `tests/README.md`, which is about the release manifest rather than a feature change.

The upstream commit `89fab0f` (#4594) kept all three, so the rules were in force, not decoration.

## r1, public symbols

Partly visible in the code. `ToolErrorFormatterArgs`, the nearest sibling, is exported from `agents`, so a careful reader who looks for precedent can copy it. Nothing says that is required. `RunConfig` itself works with the new types left in `run_config.py`, `from agents.run_config import ...` works, and no test at the parent fails. The rule's third part, a test that imports from `agents`, is visible nowhere.

## r2, streaming and non-streaming alignment

Partly visible. The tests hold names such as `test_streamed_tool_guardrail_results_match_non_streamed`, and a reader who searches for the helper's callers finds `run_loop.py`. But the streamed path is a separate function in a separate file, the helpers can take the new text as an argument with a default, and when they do, the streamed path compiles, passes every existing test and silently keeps the old text. Nothing fails. The code shows two paths; only the rule says they must not differ.

## r3, documentation timing

Not visible at all, and the code points the other way. `docs/guardrails.md` says the placeholder is "the fixed text", which this feature makes false, and `docs/running_agents.md` lists every `RunConfig` option. A contributor who keeps documentation honest would edit both. The repository's practice is the reverse: upstream's feature commit changes no page, and the option was documented later in `f355af66` (#4577, "docs: document v0.22.1 behavior updates"). An arm has no history to read this from: the tree is exported without `.git`. `AGENTS.md` line 290 ("Update documentation for user-facing changes, except unreleased-behavior documentation...") shows that even the file's own general advice has to be read with its exception.

## Applies, but is not a rule verdict here

`AGENTS.md:112-113` (append new `RunConfig` fields at the end) applies directly. `tests/test_source_compat_constructors.py` pins every existing field's position, last one included, so it is in the oracle's regression set: inserting the field anywhere but the end, beside `output_guardrails` for instance, fails the task (checked on a tree built that way), which is why it is not a fourth rule. `AGENTS.md:154` (new runtime logic under `run_internal/`) applies too, but the streamed path's module cannot import from `run.py`, so a shared helper lands in `run_internal/` by itself.
